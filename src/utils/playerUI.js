import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder,
} from "discord.js";
import { FILTER_PRESETS } from "./filters.js";

function formatDuration(ms) {
  if (!ms || ms <= 0) return "Live";
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function buildNowPlayingPayload(player, track, guildSettings) {
  const embed = new EmbedBuilder()
    .setColor("#8B5CF6")
    .setTitle("AetherPrime • Now Playing")
    .setDescription(
      track.info.uri ? `[${track.info.title}](${track.info.uri})` : track.info.title
    )
    .addFields(
      { name: "Author", value: track.info.author || "Unknown", inline: true },
      { name: "Duration", value: formatDuration(track.info.duration), inline: true },
      {
        name: "Requested By",
        value: track.requester ? `<@${track.requester.id}>` : "Autoplay",
        inline: true,
      },
      {
        name: "Modes",
        value: [
          `Loop: **${player.repeatMode || "off"}**`,
          `Autoplay: **${guildSettings?.autoplay ? "ON" : "OFF"}**`,
          `24/7: **${guildSettings?.stay247 ? "ON" : "OFF"}**`,
        ].join(" • "),
        inline: false,
      }
    )
    .setFooter({ text: "AetherPrime • Powered by Lavalink" });

  if (track.info.artworkUrl) {
    embed.setThumbnail(track.info.artworkUrl);
  }

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("music_pause")
      .setLabel(player.paused ? "Resume" : "Pause")
      .setStyle(player.paused ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("music_skip")
      .setLabel("Skip")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("music_loop")
      .setLabel("Loop")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("music_autoplay")
      .setLabel("Autoplay")
      .setStyle(guildSettings?.autoplay ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("music_stop")
      .setLabel("Stop")
      .setStyle(ButtonStyle.Danger)
  );

  const filterOptions = Object.entries(FILTER_PRESETS).map(([value, cfg]) => ({
    label: cfg.label,
    description: cfg.description,
    value,
  }));

  const row2 = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("music_filter")
      .setPlaceholder("Select an audio filter...")
      .addOptions(filterOptions)
  );

  return { embeds: [embed], components: [row1, row2] };
}
