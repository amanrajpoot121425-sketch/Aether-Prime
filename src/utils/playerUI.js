import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } from "discord.js";

function formatDuration(ms) {
  if (!ms || Number.isNaN(ms)) return "Live / Unknown";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

export function buildNowPlayingPayload(player, track, settings = {}) {
  const info = track?.info || {};
  const isPaused = Boolean(player?.paused);
  const loopMode = player?.repeatMode || "off";
  const autoplayOn = Boolean(settings.autoplay);
  const stay247On = Boolean(settings.stay247);

  const embed = new EmbedBuilder()
    .setColor(isPaused ? 0xf59e0b : 0x7c3aed)
    .setTitle("AetherPrime • Now Playing")
    .setDescription(info.uri ? `[${info.title}](${info.uri})` : `**${info.title || "Unknown Track"}**`)
    .addFields(
      { name: "Author", value: info.author || "Unknown", inline: false },
      { name: "Duration", value: formatDuration(info.length), inline: false },
      {
        name: "Requested By",
        value: track?.requester ? `<@${track.requester.id}>` : "Autoplay / System",
        inline: false,
      },
      {
        name: "Modes",
        value: `Loop: **${loopMode}** • Autoplay: **${autoplayOn ? "ON" : "OFF"}** • 24/7: **${stay247On ? "ON" : "OFF"}**`,
        inline: false,
      }
    )
    .setFooter({ text: "AetherPrime • Powered by Lavalink" });

  if (info.artworkUrl) {
    embed.setThumbnail(info.artworkUrl);
  }

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("music_pause")
      .setLabel(isPaused ? "Resume" : "Pause")
      .setStyle(isPaused ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("music_skip")
      .setLabel("Skip")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("music_prev")
      .setLabel("Previous")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("music_loop")
      .setLabel("Loop")
      .setStyle(loopMode !== "off" ? ButtonStyle.Success : ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("music_autoplay")
      .setLabel("Autoplay")
      .setStyle(autoplayOn ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("music_247")
      .setLabel("24/7")
      .setStyle(stay247On ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("music_stop")
      .setLabel("Stop")
      .setStyle(ButtonStyle.Danger)
  );

  const row3 = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("music_filter")
      .setPlaceholder("Select an audio filter...")
      .addOptions(
        { label: "None (Reset)", value: "off", description: "Clear all active audio filters" },
        { label: "Bass Boost", value: "bassboost", description: "Boost low-end frequencies" },
        { label: "Nightcore", value: "nightcore", description: "Faster tempo and higher pitch" },
        { label: "Vaporwave", value: "vaporwave", description: "Slower tempo and deeper pitch" },
        { label: "8D Audio", value: "8d", description: "Rotating spatial stereo effect" }
      )
  );

  return { embeds: [embed], components: [row1, row2, row3] };
}
