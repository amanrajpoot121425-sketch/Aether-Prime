import "dotenv/config";
import { Client, EmbedBuilder, Events, GatewayIntentBits, MessageFlags } from "discord.js";
import { LavalinkManager } from "lavalink-client";
import { FILTER_PRESETS } from "./utils/filters.js";
import { registerLavalinkEvents, refreshNowPlayingMessage, triggerAutoplayNext, reconnect247 } from "./lavalink/events.js";
import { buildNowPlayingPayload } from "./utils/playerUI.js";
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
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`;
}

function buildPingEmbed(interaction, client) {
  const ws = client.ws.ping >= 0 ? `${Math.round(client.ws.ping)}ms` : "—";
  const rtt = `${Math.max(0, Date.now() - interaction.createdTimestamp)}ms`;
  const node =
    client.lavalink?.nodeManager?.nodes?.get("aether-node") ||
    [...(client.lavalink?.nodeManager?.nodes?.values() || [])][0];
  const online = Boolean(node?.connected);
  const ram = `${(process.memoryUsage().rss / 1024 / 1024).toFixed(0)}MB`;
  const up = formatUptime(process.uptime() * 1000);

  return new EmbedBuilder()
    .setColor(online ? 0x8b5cf6 : 0xf59e0b)
    .setTitle("✦ AetherPrime")
    .setDescription(
      `> **Gateway** \`${ws}\`  •  **RTT** \`${rtt}\`\n` +
      `> **Lavalink** \`${online ? "Online" : "Reconnecting"}\`  •  **Uptime** \`${up}\`  •  **RAM** \`${ram}\``
    )
    .setFooter({ text: "AetherPrime • Pulse" });
}

function buildHelpEmbed(guildId) {
  const settings = getSettings(guildId);
  const auto = settings.autoplay ? "ON" : "OFF";
  const stay = settings.stay247 ? "ON" : "OFF";

  return new EmbedBuilder()
    .setColor(0x8b5cf6)
    .setTitle("✦ AetherPrime Guide")
    .setDescription("Clean music playback with full control right from the player panel.")
    .addFields(
      {
        name: "Commands",
        value: "`/play` Play song or link\n`/ping` Live latency & node\n`/help` This guide",
        inline: true,
      },
      {
        name: "Panel Controls",
        value: "Pause/Resume • Skip • Prev\nLoop • Autoplay • 24/7 • Stop\nFilters: Bass, Nightcore, Vapor, 8D",
        inline: true,
      },
      {
        name: "Active Modes",
        value: `Autoplay: **${auto}**  •  24/7: **${stay}**`,
        inline: false,
      }
    )
    .setFooter({ text: "AetherPrime • Aesthetic Edition" });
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
  nodes: [{ id: "aether-node", host: process.env.LAVALINK_HOST || "localhost", port: Number(process.env.LAVALINK_PORT || 2333), authorization: process.env.LAVALINK_AUTH || "youshallnotpass", secure: process.env.LAVALINK_SECURE === "true" }],
  sendToShard: (guildId, payload) => client.guilds.cache.get(guildId)?.shard?.send(payload),
  autoSkip: true,
  client: { id: process.env.CLIENT_ID, username: "AetherPrime" },
  playerOptions: {
    defaultSearchPlatform: "ytmsearch",
    onEmptyQueue: {
      destroyAfterMs: -1,
      autoPlayFunction: async (player, lastTrack) => {
        const settings = getSettings(player.guildId);
        const fallback = lastTrack || client.lastPlayedTrack.get(player.guildId);
        if (settings.autoplay && fallback?.info) {
          await triggerAutoplayNext(client, player, fallback);
        }
      },
    },
  },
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

  if (commandName === "queue") {
    if (!player || (!player.queue?.current && !player.queue?.tracks?.length)) {
      return interaction.reply({ content: "The queue is currently empty.", flags: MessageFlags.Ephemeral });
    }
    const fmt = (ms) => {
      if (!ms || Number.isNaN(ms)) return "Live";
      const sec = Math.floor(ms / 1000);
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${m}:${String(s).padStart(2, "0")}`;
    };
    const current = player.queue.current;
    const upcoming = player.queue.tracks || [];
    const lines = [];
    if (current) {
      lines.push(`**Now Playing:**\n` + `[${fmt(current.info?.length)}] ${current.info?.title || "Unknown Track"}`);
    }
    if (upcoming.length > 0) {
      const slice = upcoming.slice(0, 10).map((t, i) => `${i + 1}. \`[${fmt(t.info?.length)}] ${t.info?.title || "Unknown Track"}\``);
      lines.push(`**Up Next (${upcoming.length}):**\n${slice.join("\n")}`);
      if (upcoming.length > 10) {
        lines.push(`*...and ${upcoming.length - 10} more track(s)*`);
      }
    } else {
      lines.push("**Up Next:**\n`No more tracks in queue`");
    }
    const qEmbed = new EmbedBuilder()
      .setColor(0x7c3aed)
      .setTitle("Queue")
      .setDescription(lines.join("\n\n"))
      .setFooter({ text: `Volume: ${player.volume ?? 100}% • Loop: ${player.repeatMode || "off"}` });
    return interaction.reply({ embeds: [qEmbed] });
  }
    if (commandName === "nowplaying") {
    const current = player?.queue?.current || client.lastPlayedTrack.get(guildId);
    if (!player || !current) {
      return interaction.reply({ content: "Nothing is playing right now.", flags: MessageFlags.Ephemeral });
    }
    const info = current.info || {};
    const fmt = (ms) => {
      if (!ms || Number.isNaN(ms)) return "Live / Unknown";
      const totalSec = Math.floor(ms / 1000);
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      return h > 0
        ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
        : `${m}:${String(s).padStart(2, "0")}`;
    };
    const pos = typeof player.position === "number" ? fmt(player.position) : "0:00";
    const dur = fmt(info.length);
    const titleLine = info.uri ? `**[${info.title || "Unknown Track"}](${info.uri})**` : `**${info.title || "Unknown Track"}**`;
    const npEmbed = new EmbedBuilder()
      .setColor(player.paused ? 0xf59e0b : 0x7c3aed)
      .setTitle("Now Playing")
      .setDescription(
        [
          titleLine,
          `**Author:** ${info.author || "Unknown"}`,
          `**Time:** ${pos} / ${dur}${player.paused ? " *(Paused)*" : ""}`,
          `**Requested by:** ${current.requester ? `<@${current.requester.id}>` : "Autoplay / System"}`,
        ].join("\n")
      );
    if (info.artworkUrl) {
      npEmbed.setThumbnail(info.artworkUrl);
    }
    return interaction.reply({ embeds: [npEmbed] });
  }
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
          p = client.lavalink.createPlayer({ guildId, voiceChannelId: voiceChannel.id, textChannelId: channel.id, selfDeaf: true });
        }
        if (!p.connected) await p.connect();
        const res = await p.search({ query }, interaction.user);
        if (!res.tracks?.length) return interaction.editReply("No tracks found for your query.");
        if (res.loadType === "playlist") {
          await p.queue.add(res.tracks);
          await interaction.editReply(`Added **${res.tracks.length}** tracks from **${res.playlist?.name || "playlist"}**.`);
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
        if (next.stay247) {
          const vcId = activePlayer?.voiceChannelId || interaction.member?.voice?.channelId;
          if (vcId) {
            await reconnect247(
              client,
              {
                guildId: interaction.guildId,
                voiceChannelId: vcId,
                textChannelId: activePlayer?.textChannelId || interaction.channelId,
              },
              next
            );
            activePlayer = client.lavalink.getPlayer(interaction.guildId) || activePlayer;
          }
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
        case "music_vol_down": {
          const currentVol = typeof player.volume === "number" ? player.volume : 100;
          const nextVol = Math.max(0, currentVol - 10);
          await player.setVolume(nextVol);
          await refreshNowPlayingMessage(client, player);
          return interaction.reply({ content: `Volume: **${nextVol}%**.`, flags: MessageFlags.Ephemeral });
        }
        case "music_vol_up": {
          const currentVol = typeof player.volume === "number" ? player.volume : 100;
          const nextVol = Math.min(150, currentVol + 10);
          await player.setVolume(nextVol);
          await refreshNowPlayingMessage(client, player);
          return interaction.reply({ content: `Volume: **${nextVol}%**.`, flags: MessageFlags.Ephemeral });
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
