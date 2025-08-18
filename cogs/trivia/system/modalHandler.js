const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');

class ModalHandler {
    static createAnswerModal(questionId) {
        const modal = new ModalBuilder()
            .setCustomId(`trivia_answer_${questionId}`)
            .setTitle('🎯 Submit Your Answer');

        const answerInput = new TextInputBuilder()
            .setCustomId('trivia_answer_input')
            .setLabel('What animal is this?')
            .setStyle(TextInputStyle.Short)
            .setMinLength(1)
            .setMaxLength(50)
            .setPlaceholder('Enter the animal name...')
            .setRequired(true);

        const actionRow = new ActionRowBuilder().addComponents(answerInput);
        modal.addComponents(actionRow);

        return modal;
    }

    static async handleModalSubmit(interaction, triviaManager) {
        if (!interaction.customId.startsWith('trivia_answer_')) return false;

        const questionId = interaction.customId.replace('trivia_answer_', '');
        const userAnswer = interaction.fields.getTextInputValue('trivia_answer_input');

        await triviaManager.processAnswer(interaction, questionId, userAnswer);
        return true;
    }

    static createFeedbackModal(questionId, isCorrect, correctAnswer) {
        const modal = new ModalBuilder()
            .setCustomId(`trivia_feedback_${questionId}`)
            .setTitle(isCorrect ? '🎉 Correct Answer!' : '❌ Wrong Answer');

        const feedbackInput = new TextInputBuilder()
            .setCustomId('trivia_feedback_input')
            .setLabel(isCorrect ? 'Congratulations!' : `The correct answer was: ${correctAnswer}`)
            .setStyle(TextInputStyle.Paragraph)
            .setMinLength(0)
            .setMaxLength(500)
            .setPlaceholder(isCorrect ? 'Great job! Any feedback?' : 'Want to try another question?')
            .setRequired(false);

        const actionRow = new ActionRowBuilder().addComponents(feedbackInput);
        modal.addComponents(actionRow);

        return modal;
    }

    static async handleFeedbackSubmit(interaction) {
        if (!interaction.customId.startsWith('trivia_feedback_')) return false;

        const feedback = interaction.fields.getTextInputValue('trivia_feedback_input');
        
        if (feedback && feedback.trim()) {
            console.log(`📝 Trivia feedback from ${interaction.user.username}: ${feedback}`);
        }

        try {
            await interaction.reply({
                content: '👍 Thanks for your feedback!',
                flags: ['Ephemeral']
            });
        } catch (error) {
            console.error('Error sending feedback reply:', error);
        }

        return true;
    }
}

module.exports = ModalHandler;
