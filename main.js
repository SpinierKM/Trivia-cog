const fs = require('fs');
const path = require('path');
const http = require('http');

const { Client, GatewayIntentBits, Collection, SlashCommandBuilder, Options, PermissionsBitField } = require('discord.js');
const config = require('./config.json');

const loggingBridge = require('./cogs/events/logging-bridge.js');
const reactRolesHandler = require('./cogs/reactRoles/reactRolesHandler');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildExpressions,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.DirectMessageReactions,
  ],
  partials: ['MESSAGE', 'CHANNEL', 'REACTION', 'USER'],
  makeCache: Options.cacheWithLimits({
    MessageManager: 1000,
  }),
});

client.voiceSessions = new Map();
client.voiceSessionsmoderator = new Map();
client.commands = new Collection();
client.prefix = 'thisisastupidprefixlol';

function loadModulesRecursively(directory) {
  const files = fs.readdirSync(directory, { withFileTypes: true });
  for (const file of files) {
    const fullPath = path.join(directory, file.name);
    if (file.isDirectory()) {
      loadModulesRecursively(fullPath);
    } else if (file.name.endsWith('.js')) {
      try {
        const module = require(fullPath);
        if (module.data && typeof module.execute === 'function') {
          client.commands.set(module.data.name, module);
          console.log(`✅ Loaded Command: ${module.data.name} (${file.name})`);
        } else if (module.name && typeof module.execute === 'function' && !module.data) {
          const registerEvent = module.once ? client.once.bind(client) : client.on.bind(client);
          registerEvent(module.name, (...args) => module.execute(...args, client));
          console.log(`✅ Loaded Event: ${module.name} (${file.name})`);
        } else {
            console.log(`ℹ️  Loaded as utility: ${file.name}`);
        }
      } catch (error) {
        console.error(`❌ Failed to load module ${fullPath}:`, error);
      }
    }
  }
}

function loadDependencyHandlers(client, relativePath) {
    const absolutePath = path.join(__dirname, relativePath);
    if (!fs.existsSync(absolutePath)) {
        console.warn(`⚠️  Dependency directory not found at: ${absolutePath}. Skipping handler loading.`);
        return;
    }
    console.log(`\n--- Loading Dependency Handlers from [${relativePath}] ---`);
    const loadRecursively = (directory) => {
        const files = fs.readdirSync(directory, { withFileTypes: true });
        for (const file of files) {
            const fullPath = path.join(directory, file.name);
            if (file.isDirectory()) {
                loadRecursively(fullPath);
            } else if (file.name.endsWith('.js')) {
                try {
                    const handlerName = path.basename(file.name, '.js');
                    client[handlerName] = require(fullPath);
                    console.log(`✅ Loaded Dependency: ${handlerName}`);
                } catch (error) {
                    console.error(`❌ Failed to load dependency ${fullPath}:`, error);
                }
            }
        }
    };
    loadRecursively(absolutePath);
    console.log('--- Dependency loading complete ---');
}

const cogDirectories = ['commands', 'events', 'ticket', 'admin', 'trivia'];
for (const dir of cogDirectories) {
  console.log(`\n--- Loading modules from cog: [${dir}] ---`);
  loadModulesRecursively(path.join(__dirname, 'cogs', dir));
}
console.log('\n');

loggingBridge.execute(client);
reactRolesHandler.init(client);
loadDependencyHandlers(client, 'SKMDependencies');

if (client.logOverride) {
    client.logOverride();
}

const TriviaManager = require('./cogs/trivia/system/triviaManager.js');
client.triviaManager = new TriviaManager(client);
client.triviaManager.setupAutoTrivia(); // Start the auto-trivia loop on initialization

client.on('interactionCreate', async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      const command = client.commands.get(interaction.commandName);
      if (command) await command.execute(interaction);
      return;
    }

    // --- Trivia Interaction Routing ---
    if (interaction.customId.startsWith('trivia_')) {
      // We no longer need to check if the manager exists, as it's guaranteed to be loaded on startup.
      if (interaction.isButton()) {
        await client.triviaManager.handleAnswerSubmission(interaction);
      } else if (interaction.isModalSubmit()) {
        const ModalHandler = require('./cogs/trivia/system/modalHandler');
        if (interaction.customId.startsWith('trivia_answer_')) {
            await ModalHandler.handleModalSubmit(interaction, client.triviaManager);
        } else if (interaction.customId.startsWith('trivia_feedback_')) {
            await ModalHandler.handleFeedbackSubmit(interaction);
        }
      }
      return;
    }
    
    // --- Ticket Interaction Routing ---
    const ticketCommand = client.commands.get('ticket');
    const generateTicketEmbedCommand = client.commands.get('generate_ticket_embed');
    const handler = (ticketCommand?.handleInteraction) || (generateTicketEmbedCommand?.handleInteraction);
    if (handler) {
      if (
        (interaction.isButton() && ['create_ticket', 'claim_ticket', 'unclaim_ticket', 'lock_ticket', 'unlock_ticket', 'close_ticket', 'confirm_close_ticket', 'cancel_close_ticket', 'change_category', 'continue_with_category'].includes(interaction.customId)) ||
        (interaction.isModalSubmit() && interaction.customId.startsWith('ticket_modal')) ||
        (interaction.isStringSelectMenu() && ['ticket_category', 'ticket_category_initial', 'ticket_category_select', 'update_ticket_category'].includes(interaction.customId))
      ) {
        await handler(interaction);
        return;
      }
    }

  } catch (error) {
    console.error('❌ Top-level interaction processing error:', error);
    if (!interaction.replied && !interaction.deferred) {
      try {
        await interaction.reply({ content: '❌ An error occurred while handling this interaction.', ephemeral: true });
      } catch (replyError) {
        console.error('❌ Failed to send error reply to interaction:', replyError);
      }
    }
  }
});

client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;
    if (!message.content.startsWith(client.prefix)) return;
    const args = message.content.slice(client.prefix.length).trim().split(/ +/);
    const commandName = args.shift().toLowerCase();
    const command = client.commands.get(commandName);
    if (!command) return;
    try {
        await command.execute(message, args);
    } catch (error) {
        console.error(`❌ Error executing prefix command [${commandName}]:`, error);
        await message.reply('❌ An error occurred while executing this command.');
    }
});

client.on('ready', async () => {
  console.log(`\n🤖 Logged in as ${client.user.tag}`);
  client.user.setActivity('On IP: crescentkingdom.com', { type: 0 });

  if (config.guildId) {
    const guildIds = Array.isArray(config.guildId) ? config.guildId : [config.guildId];
    const commandsToRegister = Array.from(client.commands.values()).map(cmd => cmd.data).filter(Boolean);
    console.log(`[SYNC] Preparing to synchronize ${commandsToRegister.length} commands across ${guildIds.length} guild(s).`);

    for (const guildId of guildIds) {
        try {
            const guild = await client.guilds.fetch(guildId).catch(() => null);
            if (!guild || !guild.commands) {
                console.error(`❌ Skipped sync for guild ID ${guildId}: Could not fetch guild or command manager is unavailable.`);
                continue;
            }
            await guild.commands.set(commandsToRegister);
            console.log(`✅ Successfully synchronized commands to guild: ${guild.name} (${guild.id})`);
        } catch (error) {
            console.error(`❌ Failed to synchronize slash commands for guild ${guildId}:`, error);
        }
    }
  }
});

client.commands.set('sync', {
  data: new SlashCommandBuilder()
    .setName('sync')
    .setDescription('Force-resets and synchronizes all slash commands with the guild.')
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator)
    .setDMPermission(false),
  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });
    
    const hasPermission = await interaction.client.permissionManager.check(interaction, interaction.client.permissionManager.Levels.OWNER_MANAGER);
    if (!hasPermission) return;

    try {
        const guild = interaction.guild;
        if (!guild || !guild.commands) {
            return interaction.editReply({ content: '❌ Guild commands manager is not available.'});
        }
        
        const commandsToRegister = Array.from(interaction.client.commands.values()).map(cmd => cmd.data).filter(Boolean);
        await guild.commands.set(commandsToRegister);

        await interaction.editReply({ content: `✅ Commands successfully reset and synchronized in guild: ${guild.name}`});
    } catch (error) {
      console.error('❌ Command synchronization failed:', error);
      await interaction.editReply({ content: '❌ Failed to synchronize commands.' }).catch(() => {});
    }
  }
});

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Bot is operational.\n');
});
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🌐 HTTP server listening on port ${PORT}`);
});

process.on('unhandledRejection', (reason, p) => console.error('❌ Unhandled Rejection at:', p, 'reason:', reason));
process.on('uncaughtException', (err) => console.error('❌ Uncaught Exception:', err));
client.on('error', (err) => console.error('❌ Discord Client Error:', err));
client.on('shardError', (err) => console.error('❌ WebSocket Shard Error:', err));

// --- Bot Login ---
client.login(config.token);
