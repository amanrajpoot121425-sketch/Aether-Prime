import "dotenv/config";
import { Client, Events, GatewayIntentBits, MessageFlags } from "discord.js";
import { LavalinkManager } from "lavalink-client";
import { FILTER_PRESETS } from "./utils/filters.js";
import { registerLavalinkEvents, refreshNowPlayingMessage } from "./lavalink/events.js";
import { loadState, saveState } from "./utils/storage.js";

process.on("uncaughtException", (err) => console.error("[Uncaught Exception]:", err));
process.on("unhandledRejection", (err) => console.error("[Unhandled Rejection]:", err));

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
client.on(Events.Error, (err) => console.error("[Discord Client Error]:", err));

const persistentState = loadState();
client.persistentState = persistentState;
client.guildSettings = new Map(Object.entries(persistentState.guilds || {}));
client.nowPlayingMessages = new Map();

function getSettings(guildId) {
  if (!client.guildSettings.has(guildId)) {
    const defaults = { autoplay: false, stay247: false };
    client.guildSettings.set(guildId, defaults);
    persistentState.guilds[guildId] = defaults;
    saveState(persistentState);
  }
  return client.guildSettings.get(guildId);
}

function updateSettings(guildId, patch) {
  const current = getSettings(guildId);
  const next = { ...current, ...patch };
  client.guildSettings.set(guildId, next);
  persistentState.guilds[guildId] = next;
  saveState(persistentState);
  return next;
}

client.lavalink = new LavalinkManager({
  nodes: [{ id: "aether-node", host: process.env.LAVALINK_HOST || "localhost", port: Number(process.env.LAVALINK_PORT || 2333), authorization: process.env.LAVALINK_AUTH || "youshallnotpass", secure: process.env.LAVALINK_SECURE === "true" }],
  sendToShard: (guildId, payload) => client.guilds.cache.get(guildId)?.shard?.send(payload),
  autoSkip: true,
  client: { id: process.env.CLIENT_ID, username: "AetherPrime" },
  playerOptions: { defaultSearchPlatform: "ytmsearch", onEmptyQueue: { destroyAfterMs: 0 } },
});

registerLavalinkEvents(client);
client.on(Events.Raw, (d) => client.lavalink.sendRawData(d));

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);
  console.log(`[History] Loaded ${persistentState.history.length} previously played tracks.`);
  try { await client.lavalink.init({ id: readyClient.user.id, username: readyClient.user.username }); } catch (err) { console.error("[Lavalink Init Error]:", err); }
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      const { commandName, guildId, member, channel } = interaction;
      const settings = getSettings(guildId);
      const player = client.lavalink.getPlayer(guildId);

      if (commandName === "autoplay") {
        const next = updateSettings(guildId, { autoplay: !settings.autoplay });
        await refreshNowPlayingMessage(client, player);
        return interaction.reply(`Autoplay is now **${next.autoplay ? "ENABLED" : "DISABLED"}**.`);
      }

      if (commandName === "247") {
        const next = updateSettings(guildId, { stay247: !settings.stay247 });
        let activePlayer = player;
        if (next.stay247 && member?.voice?.channelId && !activePlayer) {
          activePlayer = client.lavalink.createPlayer({ guildId, voiceChannelId: member.voice.channelId, textChannelId: channel.id, selfDeaf: true });
          await activePlayer.connect();
        }
        await refreshNowPlayingMessage(client, activePlayer);
        return interaction.reply(`24/7 mode is now **${next.stay247 ? "ENABLED" : "DISABLED"}**.`);
      }

      const voiceChannel = member?.voice?.channel;
      if (!voiceChannel) return interaction.reply({ content: "Join a voice channel first.", flags: MessageFlags.Ephemeral });

      if (commandName === "play") {
        await interaction.deferReply();
        const query = interaction.options.getString("query", true);
        let p = player;
        if (!p) p = client.lavalink.createPlayer({ guildId, voiceChannelId: voiceChannel.id, textChannelId: channel.id, selfDeaf: true });
        if (!p.connected) await p.connect();
        const res = await p.search({ query }, interaction.user);
        if (!res.tracks?.length) return interaction.editReply("No tracks found for your query.");
        if (res.loadType === "playlist") { await p.queue.add(res.tracks); await interaction.editReply(`Added **${res.tracks.length}** tracks from **${res.playlist?.name || "playlist"}**.`); }
        else { const track = res.tracks[0]; await p.queue.add(track); await interaction.editReply(`Queued **${track.info.title}**.`); }
        if (!p.playing && !p.paused) await p.play();
        return;
      }

      if (!player || !player.queue.current) return interaction.reply({ content: "Nothing is currently playing.", flags: MessageFlags.Ephemeral });
      if (commandName === "skip") { await player.skip(); return interaction.reply("Skipped the current track."); }
      if (commandName === "filter") {
        const preset = FILTER_PRESETS[interaction.options.getString("preset", true)];
        await preset.apply(player);
        return interaction.reply(`Applied filter: **${preset.label}**.`);
      }
    }

    if (interaction.isButton()) {
      const player = client.lavalink.getPlayer(interaction.guildId);
      const settings = getSettings(interaction.guildId);
      if (!player) return interaction.reply({ content: "No active player.", flags: MessageFlags.Ephemeral });

      switch (interaction.customId) {
        case "music_pause":
          if (player.paused) {
            await player.resume();
            await refreshNowPlayingMessage(client, player);
            return interaction.reply({ content: "Resumed.", flags: MessageFlags.Ephemeral });
          } else {
            await player.pause();
            await refreshNowPlayingMessage(client, player);
            return interaction.reply({ content: "Paused.", flags: MessageFlags.Ephemeral });
          }
        case "music_skip":
          await player.skip();
          return interaction.reply({ content: "Skipped.", flags: MessageFlags.Ephemeral });
        case "music_loop":
          player.setRepeatMode(player.repeatMode === "track" ? "off" : "track");
          await refreshNowPlayingMessage(client, player);
          return interaction.reply({ content: `Track loop: **${player.repeatMode}**.`, flags: MessageFlags.Ephemeral });
        case "music_autoplay": {
          const next = updateSettings(interaction.guildId, { autoplay: !settings.autoplay });
          await refreshNowPlayingMessage(client, player);
          return interaction.reply({ content: `Autoplay: **${next.autoplay ? "ON" : "OFF"}**.`, flags: MessageFlags.Ephemeral });
        }
        case "music_stop":
          updateSettings(interaction.guildId, { stay247: false });
          await player.destroy();
          return interaction.reply({ content: "Stopped and left voice.", flags: MessageFlags.Ephemeral });
      }
    }

    if (interaction.isStringSelectMenu() && interaction.customId === "music_filter") {
      const player = client.lavalink.getPlayer(interaction.guildId);
      if (!player) return interaction.reply({ content: "No active player.", flags: MessageFlags.Ephemeral });
      const preset = FILTER_PRESETS[interaction.values[0]];
      if (preset) {
        await preset.apply(player);
        return interaction.reply({ content: `Filter set to **${preset.label}**.`, flags: MessageFlags.Ephemeral });
      }
    }
  } catch (err) {
    console.error("[Interaction Error - Bot Stayed Online]:", err);
    const msg = { content: "Something went wrong with that action, but I'm still online.", flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) await interaction.followUp(msg).catch(() => {});
    else await interaction.reply(msg).catch(() => {});
  }
});

client.login(process.env.DISCORD_TOKEN);
