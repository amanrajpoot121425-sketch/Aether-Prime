import "dotenv/config";
import { Client, Events, GatewayIntentBits } from "discord.js";
import { LavalinkManager } from "lavalink-client";
import { FILTER_PRESETS } from "./utils/filters.js";
import { registerLavalinkEvents } from "./lavalink/events.js";

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.guildSettings = new Map();

function getSettings(guildId) {
  if (!client.guildSettings.has(guildId)) {
    client.guildSettings.set(guildId, { autoplay: false, stay247: false });
  }
  return client.guildSettings.get(guildId);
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
  sendToShard: (guildId, payload) => {
    client.guilds.cache.get(guildId)?.shard?.send(payload);
  },
  autoSkip: true,
  client: {
    id: process.env.CLIENT_ID,
    username: "AetherPrime",
  },
  playerOptions: {
    defaultSearchPlatform: "ytmsearch",
    onEmptyQueue: {
      destroyAfterMs: 0,
    },
  },
});

registerLavalinkEvents(client);

client.on(Events.Raw, (d) => {
  client.lavalink.sendRawData(d);
});

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);
  await client.lavalink.init({
    id: readyClient.user.id,
    username: readyClient.user.username,
  });
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isChatInputCommand()) {
    const { commandName, guildId, member, channel } = interaction;
    const settings = getSettings(guildId);

    if (commandName === "autoplay") {
      settings.autoplay = !settings.autoplay;
      return interaction.reply(
        `Autoplay is now **${settings.autoplay ? "ENABLED" : "DISABLED"}**.`
      );
    }

    if (commandName === "247") {
      settings.stay247 = !settings.stay247;
      let player = client.lavalink.getPlayer(guildId);

      if (settings.stay247 && member?.voice?.channelId && !player) {
        player = client.lavalink.createPlayer({
          guildId,
          voiceChannelId: member.voice.channelId,
          textChannelId: channel.id,
          selfDeaf: true,
        });
        await player.connect();
      }
      return interaction.reply(
        `24/7 mode is now **${settings.stay247 ? "ENABLED" : "DISABLED"}**.`
      );
    }

    const voiceChannel = member?.voice?.channel;
    if (!voiceChannel) {
      return interaction.reply({
        content: "Join a voice channel first.",
        ephemeral: true,
      });
    }

    let player = client.lavalink.getPlayer(guildId);

    if (commandName === "play") {
      await interaction.deferReply();
      const query = interaction.options.getString("query", true);

      if (!player) {
        player = client.lavalink.createPlayer({
          guildId,
          voiceChannelId: voiceChannel.id,
          textChannelId: channel.id,
          selfDeaf: true,
        });
      }
      if (!player.connected) {
        await player.connect();
      }

      const res = await player.search({ query }, interaction.user);
      if (!res.tracks?.length) {
        return interaction.editReply("No tracks found for your query.");
      }

      if (res.loadType === "playlist") {
        await player.queue.add(res.tracks);
        await interaction.editReply(
          `Added **${res.tracks.length}** tracks from **${res.playlist?.name || "playlist"}**.`
        );
      } else {
        const track = res.tracks[0];
        await player.queue.add(track);
        await interaction.editReply(`Queued **${track.info.title}**.`);
      }

      if (!player.playing && !player.paused) {
        await player.play();
      }
      return;
    }

    if (!player || !player.queue.current) {
      return interaction.reply({
        content: "Nothing is currently playing.",
        ephemeral: true,
      });
    }

    if (commandName === "skip") {
      await player.skip();
      return interaction.reply("Skipped the current track.");
    }

    if (commandName === "filter") {
      const presetKey = interaction.options.getString("preset", true);
      const preset = FILTER_PRESETS[presetKey];
      await preset.apply(player);
      return interaction.reply(`Applied filter: **${preset.label}**.`);
    }
  }

  if (interaction.isButton()) {
    const player = client.lavalink.getPlayer(interaction.guildId);
    const settings = getSettings(interaction.guildId);

    if (!player) {
      return interaction.reply({ content: "No active player.", ephemeral: true });
    }

    switch (interaction.customId) {
      case "music_pause":
        if (player.paused) {
          await player.resume();
          return interaction.reply({ content: "Resumed.", ephemeral: true });
        } else {
          await player.pause();
          return interaction.reply({ content: "Paused.", ephemeral: true });
        }
      case "music_skip":
        await player.skip();
        return interaction.reply({ content: "Skipped.", ephemeral: true });
      case "music_loop":
        player.setRepeatMode(player.repeatMode === "track" ? "off" : "track");
        return interaction.reply({
          content: `Track loop: **${player.repeatMode}**.`,
          ephemeral: true,
        });
      case "music_autoplay":
        settings.autoplay = !settings.autoplay;
        return interaction.reply({
          content: `Autoplay: **${settings.autoplay ? "ON" : "OFF"}**.`,
          ephemeral: true,
        });
      case "music_stop":
        settings.stay247 = false;
        await player.destroy();
        return interaction.reply({ content: "Stopped and left voice.", ephemeral: true });
    }
  }

  if (interaction.isStringSelectMenu() && interaction.customId === "music_filter") {
    const player = client.lavalink.getPlayer(interaction.guildId);
    if (!player) {
      return interaction.reply({ content: "No active player.", ephemeral: true });
    }
    const chosen = interaction.values[0];
    const preset = FILTER_PRESETS[chosen];
    if (preset) {
      await preset.apply(player);
      return interaction.reply({
        content: `Filter set to **${preset.label}**.`,
        ephemeral: true,
      });
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
