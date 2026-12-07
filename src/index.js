import "dotenv/config";
import { Client, EmbedBuilder, Events, GatewayIntentBits, MessageFlags } from "discord.js";
import { LavalinkManager } from "lavalink-client";
import { FILTER_PRESETS } from "./utils/filters.js";
import { registerLavalinkEvents, refreshNowPlayingMessage, triggerAutoplayNext } from "./lavalink/events.js";
import { loadState, saveState } from "./utils/storage.js";

process.on("uncaughtException", (err) => console.error("[Uncaught Exception]:", err));
process.on("unhandledRejection", (err) => console.error("[Unhandled Rejection]:", err));

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
client.on(Events.Error, (err) => console.error("[Discord Client Error]:", err));

const persistentState = loadState();
client.persistentState = persistentState;
client.guildSettings = new Map(Object.entries(persistentState.guilds || {}));
client.nowPlayingMessages = new Map();
client.prevTracks = new Map();
client.lastPlayedTrack = new Map();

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

function formatUptime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(" ");
}

function buildPingEmbed(interaction, client) {
  const wsPing = Math.round(client.ws.ping);
  const apiLatency = Math.max(0, Date.now() - interaction.createdTimestamp);
  const node =
    client.lavalink?.nodeManager?.nodes?.get("aether-node") ||
    [...(client.lavalink?.nodeManager?.nodes?.values() || [])][0];
  const nodeConnected = Boolean(node?.connected);
  const memMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);

  return new EmbedBuilder()
    .setColor(nodeConnected ? 0x10b981 : 0xf59e0b)
    .setTitle("AetherPrime • System Latency")
    .setDescription("Live connection and response metrics for AetherPrime.")
    .addFields(
      { name: "Bot Gateway", value: `\`${wsPing >= 0 ? `${wsPing} ms` : "Checking..."}\``, inline: true },
      { name: "Interaction RTT", value: `\`${apiLatency} ms\``, inline: true },
      { name: "Lavalink Node", value: nodeConnected ? "`Connected`" : "`Reconnecting`", inline: true },
      { name: "Uptime", value: `\`${formatUptime(process.uptime() * 1000)}\``, inline: true },
      { name: "Memory (RSS)", value: `\`${memMb} MB\``, inline: true },
      { name: "History Saved", value: `\`${client.persistentState?.history?.length || 0} tracks\``, inline: true }
    )
    .setFooter({ text: "AetherPrime • Railway Persistent Runtime" })
    .setTimestamp();
}

function buildHelpEmbed(guildId) {
  const settings = getSettings(guildId);
  return new EmbedBuilder()
    .setColor(0x7c3aed)
    .setTitle("AetherPrime • Command & Panel Guide")
    .setDescription("Use `/play` to start playback, then control everything else directly from the **Now Playing** panel.")
    .addFields(
      {
        name: "Slash Commands",
        value: [
          "`/play <query>` — Play a song, link, or playlist in your voice channel.",
          "`/ping` — Check WebSocket latency, response time, Lavalink status, and uptime.",
          "`/help` — Show this command and player panel guide.",
        ].join("\n"),
        inline: false,
      },
      {
        name: "Player Panel Controls",
        value: [
          "**Pause / Resume** — Pause or resume current playback.",
          "**Skip / Previous** — Jump to the next track or replay a recent track.",
          "**Loop** — Toggle track repeat on or off.",
          "**Autoplay / 24/7** — Toggle similar-track autoplay and 24/7 voice stay directly on the panel.",
          "**Stop & Filters** — Stop playback/leave voice, or pick **None**, **Bass Boost**, **Nightcore**, **Vaporwave**, or **8D Audio**.",
        ].join("\n"),
        inline: false,
      },
      {
        name: "Server Persistence",
        value: `Autoplay: **${settings.autoplay ? "ON" : "OFF"}** • 24/7: **${settings.stay247 ? "ON" : "OFF"}** • Saved to persistent storage across restarts.`,
        inline: false,
      }
    )
    .setFooter({ text: "AetherPrime • Powered by Lavalink" });
}

async function safeSkip(client, player, settings) {
  const current = player.queue.current || client.lastPlayedTrack.get(player.guildId);
  const queuedCount = player.queue?.tracks?.length || 0;
  if (queuedCount > 0) {
    await player.skip();
    return "Skipped to next track.";
  }
  if (settings?.autoplay && current?.info) {
    const playedNext = await triggerAutoplayNext(client, player, current);
    if (playedNext) return "Skipped to autoplay track.";
  }
  if (typeof player.stopPlaying === "function") {
    await player.stopPlaying();
  } else {
    await player.skip();
  }
  return "Stopped track (no more tracks in queue).";
}

client.lavalink = new LavalinkManager({
  nodes: [
    {
      id: "aether-node",
      host: process.env.LAVALINK_HOST || "localhost",
      port: Number(process.env.LAVALINK_PORT || 2333),
      authorization: process.env.LAVALINK_AUTH || "youshallnotpass",
      secure: process.env.LAVALINK_SECURE === "true",
    },
  ],
  sendToShard: (guildId, payload) => client.guilds.cache.get(guildId)?.shard?.send(payload),
  autoSkip: true,
  client: { id: process.env.CLIENT_ID, username: "AetherPrime" },
  playerOptions: { defaultSearchPlatform: "ytmsearch", onEmptyQueue: { destroyAfterMs: -1 } },
});

registerLavalinkEvents(client);
client.on(Events.Raw, (d) => client.lavalink.sendRawData(d));

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);
  console.log(`[History] Loaded ${persistentState.history.length} previously played tracks.`);
  try {
    await client.lavalink.init({ id: readyClient.user.id, username: readyClient.user.username });
  } catch (err) {
    console.error("[Lavalink Init Error]:", err);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      const { commandName, guildId, member, channel } = interaction;
      const player = client.lavalink.getPlayer(guildId);

      if (commandName === "ping") {
        return interaction.reply({ embeds: [buildPingEmbed(interaction, client)] });
      }

      if (commandName === "help") {
        return interaction.reply({ embeds: [buildHelpEmbed(guildId)] });
      }

      if (commandName === "play") {
        const voiceChannel = member?.voice?.channel;
        if (!voiceChannel) {
          return interaction.reply({ content: "Join a voice channel first.", flags: MessageFlags.Ephemeral });
        }

        await interaction.deferReply();
        const query = interaction.options.getString("query", true);
        let p = player;
        if (!p) {
          p = client.lavalink.createPlayer({
            guildId,
            voiceChannelId: voiceChannel.id,
            textChannelId: channel.id,
            selfDeaf: true,
          });
        }
        if (!p.connected) await p.connect();
        const res = await p.search({ query }, interaction.user);
        if (!res.tracks?.length) return interaction.editReply("No tracks found for your query.");
        if (res.loadType === "playlist") {
          await p.queue.add(res.tracks);
          await interaction.editReply(
            `Added **${res.tracks.length}** tracks from **${res.playlist?.name || "playlist"}**.`
          );
        } else {
          const track = res.tracks[0];
          await p.queue.add(track);
          await interaction.editReply(`Queued **${track.info.title}**.`);
        }
        if (!p.playing && !p.paused) await p.play();
        return;
      }

      return interaction.reply({
        content: "This command has been removed. Use `/play`, `/ping`, or `/help`.",
        flags: MessageFlags.Ephemeral,
      });
    }

    if (interaction.isButton()) {
      const player = client.lavalink.getPlayer(interaction.guildId);
      const settings = getSettings(interaction.guildId);

      if (interaction.customId === "music_autoplay") {
        const next = updateSettings(interaction.guildId, { autoplay: !settings.autoplay });
        await refreshNowPlayingMessage(client, player);
        return interaction.reply({ content: `Autoplay: **${next.autoplay ? "ON" : "OFF"}**.`, flags: MessageFlags.Ephemeral });
      }

      if (interaction.customId === "music_247") {
        const next = updateSettings(interaction.guildId, { stay247: !settings.stay247 });
        let activePlayer = player;
        if (next.stay247 && interaction.member?.voice?.channelId && !activePlayer) {
          activePlayer = client.lavalink.createPlayer({
            guildId: interaction.guildId,
            voiceChannelId: interaction.member.voice.channelId,
            textChannelId: interaction.channelId,
            selfDeaf: true,
          });
          await activePlayer.connect();
        }
        await refreshNowPlayingMessage(client, activePlayer);
        return interaction.reply({ content: `24/7 mode: **${next.stay247 ? "ON" : "OFF"}**.`, flags: MessageFlags.Ephemeral });
      }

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
        case "music_skip": {
          const msg = await safeSkip(client, player, settings);
          return interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
        }
        case "music_prev": {
          const list = client.prevTracks.get(interaction.guildId) || [];
          const prevTrack = list.pop();
          client.prevTracks.set(interaction.guildId, list);
          if (!prevTrack) {
            return interaction.reply({ content: "No previous track available.", flags: MessageFlags.Ephemeral });
          }
          if (player.queue.current) {
            await player.queue.add(player.queue.current, 0).catch(async () => {
              await player.queue.add(player.queue.current);
            });
          }
          await player.queue.add(prevTrack, 0).catch(async () => {
            await player.queue.add(prevTrack);
          });
          await player.skip().catch(async () => {
            await player.play({ track: prevTrack });
          });
          return interaction.reply({ content: `Playing previous: **${prevTrack.info?.title || "Track"}**.`, flags: MessageFlags.Ephemeral });
        }
        case "music_loop":
          player.setRepeatMode(player.repeatMode === "track" ? "off" : "track");
          await refreshNowPlayingMessage(client, player);
          return interaction.reply({ content: `Track loop: **${player.repeatMode}**.`, flags: MessageFlags.Ephemeral });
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
