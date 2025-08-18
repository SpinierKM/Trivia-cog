const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const ImageBank = require('./imageBank');
const PointTracker = require('./utils/pointTracker');
const AnswerValidator = require('./utils/answerValidator');
const fs = require('fs');
const path = require('path');
const config = require('../../../config.json');

class TriviaManager {
    constructor(client) {
        this.client = client;
        this.answered = new Map(); 
        this.imageBank = new ImageBank();
        this.pointTracker = new PointTracker();
        this.activeQuestions = new Map(); 
        this.questionTimeout = 180000; 
        this.autoTriviaInterval = null;
        this.cleanupQueue = new Map();
        
        this.TRIVIA_ROLE_ID = config.TRIVIA_ROLE_ID;
        this.TRIVIA_CHANNEL_IDS = config.TRIVIA_CHANNEL_ID || [];
        
        this.AUTO_TRIVIA_MIN_DELAY = 60 * 60 * 1000;
        this.AUTO_TRIVIA_MAX_DELAY = 150 * 60 * 1000;
        this.autoTriviaEnabled = true; 

        this.is_sent = null;
        this.lastMessageTimestamp = null; 
        this.logFilePath = path.resolve(__dirname, './data/triviaMessageLog.txt');
        this.instanceId = Math.random().toString(36).substring(7);
        
        const logDir = path.dirname(this.logFilePath);
        if (!fs.existsSync(logDir)) {
            try {
                fs.mkdirSync(logDir, { recursive: true });
                console.log(`[Instance:${this.instanceId}] Created logging directory at:`, logDir);
            } catch (error) {
                console.error(`[Instance:${this.instanceId}] ❌ Failed to create logging directory:`, error);
            }
        }
        
        console.log(`[CONSTRUCTOR] TriviaManager instance ${this.instanceId} has been created.`);
    }
    
    enableAutoTrivia() {
        if (this.TRIVIA_CHANNEL_IDS.length === 0) {
            console.warn(`[Instance:${this.instanceId}] ⚠️ Cannot enable auto trivia: No channels configured.`);
            return false;
        }
        this.autoTriviaEnabled = true;
        this.setupAutoTrivia();
        console.log(`[Instance:${this.instanceId}] ✅ Auto trivia enabled.`);
        return true;
    }
    
    disableAutoTrivia() {
        this.autoTriviaEnabled = false;
        this.stopAutoTrivia();
        console.log(`[Instance:${this.instanceId}] 🛑 Auto trivia disabled.`);
    }
        
    setupAutoTrivia() {
        if (!this.autoTriviaEnabled || this.TRIVIA_CHANNEL_IDS.length === 0) {
            console.log(`[Instance:${this.instanceId}] Auto trivia setup skipped.`);
            return;
        }

        const self = this; 
        
        const scheduleNext = () => {
            console.log("beginning of scheduleNext function")
            const delay = Math.floor(Math.random() * (this.AUTO_TRIVIA_MAX_DELAY - this.AUTO_TRIVIA_MIN_DELAY + 1)) + this.AUTO_TRIVIA_MIN_DELAY;
            this.autoTriviaInterval = setTimeout(() => {
                if (self.autoTriviaEnabled) {
                    console.log(`[TIMER] Auto-trivia timer fired. Using instance ${self.instanceId} to send question.`);
                    console.log("right before sending random message")
                    self.sendRandomTrivia(); 
                    console.log("sendRandomTriviaMessage solved")
                    scheduleNext();
                }
            }, delay);
            console.log(`[SETUP] Auto trivia scheduled by instance ${this.instanceId}. Next run in ${Math.round(delay / 60000)} minutes.`);
        };
        scheduleNext();
    }
    
    async sendRandomTrivia() {
        console.log("beginning of sendRandomTrivia function")
        if (!this.autoTriviaEnabled || this.TRIVIA_CHANNEL_IDS.length === 0) return;
        
        for (const channelId of this.TRIVIA_CHANNEL_IDS) {
            try {
                const channel = await this.client.channels.fetch(channelId);
                if (channel) {
                    await this.startTriviaQuestion(channel);
                } else {
                    console.warn(`[Instance:${this.instanceId}] ⚠️ Could not find channel with ID: ${channelId}`);
                }
            } catch (error) {
                console.error(`[Instance:${this.instanceId}] ❌ Error sending auto trivia to channel ${channelId}:`, error.stack || error);
            }
        }
    }
    getTriviaRoleMention() {
        return this.TRIVIA_ROLE_ID ? `<@&${this.TRIVIA_ROLE_ID}>` : '';
    }
    
    async startTriviaQuestion(channel, forcedQuestion = null) {
        const operationId = Math.random().toString(36).substring(7);
        let questionId = 'N/A';
        const logPrefix = () => `[Instance:${this.instanceId}][OP:${operationId}][Q:${questionId}]`;

        // 1. Pre-fetch and validate question data
        const question = forcedQuestion || this.imageBank.getRandomQuestion();
        if (!question || !question.id) {
            console.error(`${logPrefix()} ❌ FATAL: getRandomQuestion() returned a null or invalid question object.`);
            return null;
        }
        questionId = question.id;

        const fullQuestionData = this.imageBank.getQuestionById(question.id);
        if (!fullQuestionData) {
            console.error(`${logPrefix()} ❌ FATAL: Could not retrieve full question data for ID ${questionId}. Aborting.`);
            return null;
        }

        // 2. Add the question to the active map with a temporary key (operationId)
        // This makes it required to add to active messages before sending.
        this.activeQuestions.set(operationId, {
            ...fullQuestionData,
            channelId: channel.id,
            startTime: Date.now(),
            participants: new Set(),
            isPending: true // Flag to indicate it's not yet sent
        });
        console.log(`${logPrefix()} Question registered with temporary ID. Preparing to send.`);

        let message;
        try {
            // 3. Prepare the message components
            const colors = config.colors || {};
            const embed = new EmbedBuilder().setTitle(`🎯 Who's that animal!`).setDescription('🤔 Can you guess what animal this is?').setColor(colors.primary || '#00ff88').setFooter({ text: `Question ID: ${question.id} | Difficulty: ${question.difficulty}`, iconURL: this.client.user.displayAvatarURL() }).setTimestamp();
            const submitButton = new ButtonBuilder().setCustomId(`trivia_submit_${question.id}`).setLabel('📩 Submit Answer').setStyle(ButtonStyle.Primary);
            const row = new ActionRowBuilder().addComponents(submitButton);

            let files = [];
            if (question.imagePath && this.imageExists(question.imagePath)) {
                embed.setImage('attachment://trivia_question.png');
                files.push(new AttachmentBuilder(question.imagePath, { name: 'trivia_question.png' }));
            } else if (question.imagePath) {
                console.warn(`${logPrefix()} Image not found at path: ${question.imagePath}`);
            }

            const messageOptions = { embeds: [embed], components: [row], files: files };
            if (this.TRIVIA_ROLE_ID) {
                messageOptions.content = this.getTriviaRoleMention();
                messageOptions.allowedMentions = { roles: [this.TRIVIA_ROLE_ID] };
            }

            if (this.is_sent !== null) {
                console.warn(`${logPrefix()} ⚠️ A trivia message is already marked as sent (${this.is_sent}). Aborting.`);
                this.activeQuestions.delete(operationId); // Clean up the temporary entry
                return null;
            }

            // 4. Send the message
            console.log(`${logPrefix()} About to send message to Discord...`);
            message = await channel.send(messageOptions);
            console.log(`${logPrefix()} ✅ Message sent successfully. Message ID: ${message.id}`);
            this.is_sent = message.id;

            // 5. Promote the temporary question to a permanent one using the real message.id
            const pendingQuestionData = this.activeQuestions.get(operationId);
            if (!pendingQuestionData) {
                console.error(`${logPrefix()} ❌ FATAL: Pending question data disappeared after message was sent. Cannot register. Orphan Message ID: ${message.id}`);
                await message.delete().catch(e => console.error(`${logPrefix()} Failed to delete ghost message:`, e));
                this.is_sent = null;
                return null;
            }
            
            this.activeQuestions.delete(operationId); // Remove the temporary entry

            this.activeQuestions.set(message.id, {
                ...pendingQuestionData,
                messageId: message.id,
                isPending: false // Update status
            });
            this.answered.set(message.id, null);
            console.log(`${logPrefix()} ✅ Question successfully promoted to active with Message ID: ${message.id}.`);

            // 6. Log and set timeout as before
            const now = Date.now();
            let minutesSinceLast = 'N/A';
            if (this.lastMessageTimestamp) {
                minutesSinceLast = ((now - this.lastMessageTimestamp) / 60000).toFixed(2);
            }
            const logEntry = `// Timestamp: ${new Date(now).toISOString()} | Instance: ${this.instanceId} | QID: ${questionId} | Chan: ${channel.id} | Msg: ${message.id} | Mins Since Last: ${minutesSinceLast}\n`;
            fs.appendFileSync(this.logFilePath, logEntry);
            this.lastMessageTimestamp = now;

            setTimeout(() => { this.timeoutQuestion(message.id); }, this.questionTimeout);

            return message;
        } catch (error) {
            console.error(`${logPrefix()} ❌ CATASTROPHIC ERROR in startTriviaQuestion:`, error.stack || error);
            // On error, ensure the temporary entry and any state variables are cleaned up
            this.activeQuestions.delete(operationId);
            if (message && this.is_sent === message.id) {
                this.is_sent = null;
            }
            return null;
        }
    }
    
    async timeoutQuestion(messageId) {
        const questionData = this.activeQuestions.get(messageId);
        if (!questionData) {
            console.warn(`[Instance:${this.instanceId}][Timeout] Tried to time out a question with Message ID ${messageId}, but it was not in the active map.`);
            return;
        }

        const logPrefix = `[Instance:${this.instanceId}][Q:${questionData.id}]`;
        try {
            const channel = await this.client.channels.fetch(questionData.channelId);
            const message = await channel.messages.fetch(messageId);
            const colors = config.colors || {};
            const timeoutEmbed = new EmbedBuilder().setTitle('⏰ Time\'s Up!').setDescription(`The answer was: **${questionData.answer}**`).setColor(colors.warning || '#ffaa00').setFooter({ text: `Question ID: ${questionData.id} | Nobody got it right this time!`, iconURL: this.client.user.displayAvatarURL() }).setTimestamp();
            const disabledButton = new ButtonBuilder().setCustomId(`trivia_submit_${questionData.id}`).setLabel('📩 Submit Answer').setStyle(ButtonStyle.Secondary).setDisabled(true);
            const row = new ActionRowBuilder().addComponents(disabledButton);
            
            if (questionData.imagePathSolved && this.imageExists(questionData.imagePathSolved)) {
                timeoutEmbed.setImage('attachment://trivia_timeout.png');
                const attachment = new AttachmentBuilder(questionData.imagePathSolved, { name: 'trivia_timeout.png' });
                await message.edit({ content: '⏰ Time\'s up! No one answered in time.', embeds: [timeoutEmbed], components: [row], files: [attachment] });
            } else {
                 if(questionData.imagePathSolved) console.warn(`${logPrefix} Timeout solved image not found: ${questionData.imagePathSolved}`);
                 await message.edit({ content: '⏰ Time\'s up! No one answered in time.', embeds: [timeoutEmbed], components: [row], files: [] });
            }
            
        } catch (error) {
            console.error(`${logPrefix} ❌ Error handling question timeout for Message ID ${messageId}:`, error.stack || error);
        } finally {
            this.activeQuestions.delete(messageId);
            this.answered.delete(messageId);
            this.queueMessageCleanup(questionData.channelId, messageId);
        }
    }

    async handleAnswerSubmission(interaction) {
        const questionId = interaction.customId.replace('trivia_submit_', '');
        const logPrefix = `[Instance:${this.instanceId}][Q:${questionId}]`;
        
        console.log(`${logPrefix} Handling submission from User ${interaction.user.id}. Map contents:`, Array.from(this.activeQuestions.keys()));
        
        let questionData = null;
        for (const data of this.activeQuestions.values()) {
            if (data.id === questionId) {
                questionData = data;
                break;
            }
        }

        if (!questionData) {
            console.log(`${logPrefix} Could NOT find question for submission. Replying with 'expired'.`);
            return await interaction.reply({ content: '❌ This trivia question has expired or is no longer active.', ephemeral: true });
        }
        
        try {
            const modal = require('./modalHandler').createAnswerModal(questionId);
            await interaction.showModal(modal);
        } catch (error) {
            console.error(`${logPrefix} ❌ Failed to show modal for User ${interaction.user.id}:`, error.stack || error);
            if (!interaction.replied && !interaction.deferred) {
                await interaction.reply({ content: '❌ Unable to show the modal.', ephemeral: true }).catch(()=>{});
            }
        }
    }

    async processAnswer(interaction, questionId, userAnswer) {
        const logPrefix = `[Instance:${this.instanceId}][Q:${questionId}]`;
        let questionData = null;
        let messageId = null;
        for (const [msgId, data] of this.activeQuestions.entries()) {
            if (data.id === questionId) {
                questionData = data;
                messageId = msgId;
                break;
            }
        }
        if (!questionData) {
            console.warn(`${logPrefix} User ${interaction.user.id} tried to answer an expired/unknown question.`);
            return await interaction.reply({ content: '❌ This trivia question has expired.', ephemeral: true }).catch(()=>{});
        }

        const validation = AnswerValidator.validateAnswer(userAnswer, questionData.answer, questionData.alternativeAnswers);
        if (validation.isCorrect) {
            await this.handleCorrectAnswer(interaction, questionData, messageId, userAnswer);
        } else {
            await interaction.reply({ content: '❌ Wrong Answer! Please try again!', ephemeral: true }).catch(()=>{});
        }
    }

    async handleCorrectAnswer(interaction, questionData, messageId, userAnswer) {
        const logPrefix = `[Instance:${this.instanceId}][Q:${questionData.id}]`;
        if (this.answered.get(messageId) !== null) {
            return await interaction.reply({ content: `❌ Sorry, <@${this.answered.get(messageId)}> answered first!`, ephemeral: true }).catch(()=>{});
        }
        this.answered.set(messageId, interaction.user.id);
        
        try {
            await interaction.deferUpdate();
            if (!this.activeQuestions.has(messageId)) return;
            
            const pointsAwarded = config.trivia?.pointsPerCorrectAnswer || 10;
            let totalPoints = pointsAwarded;
            try {
                totalPoints = await this.pointTracker.addPoints(interaction.user.id, pointsAwarded, interaction.user.username);
            } catch (pointError) {
                console.warn(`${logPrefix} ⚠️ Could not add points to tracker for User ${interaction.user.id}:`, pointError);
            }
            
            const channel = await this.client.channels.fetch(questionData.channelId);
            const message = await channel.messages.fetch(messageId);
            const colors = config.colors || {};
            const successEmbed = new EmbedBuilder().setTitle(`🎯 That's right, it's a ${questionData.answer}!`).setDescription(`✅ **${interaction.user.username}** got it right!`).setColor(colors.success || '#00ff00').setFooter({ text: `Question ID: ${questionData.id} | Answered correctly!`, iconURL: this.client.user.displayAvatarURL() }).setTimestamp();
            
            let files = [];
            if (questionData.imagePathSolved && this.imageExists(questionData.imagePathSolved)) {
                successEmbed.setImage('attachment://trivia_solved.png');
                files.push(new AttachmentBuilder(questionData.imagePathSolved, { name: 'trivia_solved.png' }));
            } else if (questionData.imagePathSolved) {
                console.warn(`${logPrefix} Correct answer solved image not found: ${questionData.imagePathSolved}`);
            }

            const disabledButton = new ButtonBuilder().setCustomId(`trivia_submit_${questionData.id}`).setLabel('✅ Answered Correctly!').setStyle(ButtonStyle.Success).setDisabled(true);
            const row = new ActionRowBuilder().addComponents(disabledButton);
            await message.edit({ content: `🎉 ${interaction.user} is right! +${pointsAwarded} points. (Total: ${totalPoints})`, embeds: [successEmbed], components: [row], files });
            
            this.activeQuestions.delete(messageId);
            this.answered.delete(messageId);
            this.queueMessageCleanup(channel.id, message.id);
            
        } catch (error) {
            console.error(`${logPrefix} ❌ Error handling correct answer for Message ID ${messageId}:`, error.stack || error);
            this.answered.set(messageId, null); // Re-open the question if editing fails
        }
    }

    queueMessageCleanup(channelId, messageId, delay = 5 * 60 * 1000) {
        if (this.cleanupQueue.has(messageId)) return;
        const timeout = setTimeout(async () => {
            try {
                const channel = await this.client.channels.fetch(channelId);
                const message = await channel.messages.fetch(messageId);
                await message.delete();
                this.is_sent = null;
            } catch (err) {
                if (err.code !== 10008) { // 10008 = Unknown Message, it was likely already deleted.
                    console.warn(`[Instance:${this.instanceId}] ⚠️ Failed to delete message ${messageId}:`, err);
                }
            } finally {
                this.cleanupQueue.delete(messageId);
            }
        }, delay);
        this.cleanupQueue.set(messageId, timeout);
    }
 
    imageExists(imagePath) {
        try {
            return fs.existsSync(path.resolve(imagePath));
        } catch (error) {
            console.error(`[Instance:${this.instanceId}] 🔍 imageExists check error for ${imagePath}:`, error);
            return false;
        }
    }
    
    updateAutoTriviaSettings(minDelayMinutes, maxDelayMinutes) {
        this.AUTO_TRIVIA_MIN_DELAY = minDelayMinutes * 60 * 1000;
        this.AUTO_TRIVIA_MAX_DELAY = maxDelayMinutes * 60 * 1000;
        if (this.autoTriviaEnabled) {
            this.stopAutoTrivia();
            this.setupAutoTrivia();
        }
    }
    
    setTriviaChannels(channelIds) {
        this.TRIVIA_CHANNEL_IDS = channelIds;
        if (channelIds.length === 0) this.disableAutoTrivia();
    }
    
    getStats() {
        return {
            activeQuestions: this.activeQuestions.size,
            totalQuestions: this.imageBank.getTotalQuestions(),
            totalUsers: this.pointTracker ? this.pointTracker.getTotalUsers() : 0,
            imageBank: this.imageBank.getStats(),
            autoTrivia: { isRunning: !!this.autoTriviaInterval, enabled: this.autoTriviaEnabled, minDelayMinutes: Math.round(this.AUTO_TRIVIA_MIN_DELAY / 60000), maxDelayMinutes: Math.round(this.AUTO_TRIVIA_MAX_DELAY / 60000), channels: this.TRIVIA_CHANNEL_IDS },
            configStatus: { hasRoleId: !!this.TRIVIA_ROLE_ID, hasChannels: this.TRIVIA_CHANNEL_IDS.length > 0, configLoaded: !!config }
        };
    }
    
    getLeaderboard(limit = 10) {
        try {
            return this.pointTracker.getLeaderboard(limit);
        } catch (error) {
            console.error(`[Instance:${this.instanceId}] ❌ Error getting leaderboard:`, error.stack || error);
            return [];
        }
    }
    
    getUserStats(userId) {
        try {
            return this.pointTracker.getUserStats(userId);
        } catch (error) {
            console.error(`[Instance:${this.instanceId}] ❌ Error getting user stats for User ${userId}:`, error.stack || error);
            return { points: 0 };
        }
    }
    
    stopAutoTrivia() {
        if (this.autoTriviaInterval) {
            clearTimeout(this.autoTriviaInterval);
            this.autoTriviaInterval = null;
            console.log(`[Instance:${this.instanceId}] 🛑 Auto trivia timer stopped.`);
        }
    }
}

module.exports = TriviaManager;
