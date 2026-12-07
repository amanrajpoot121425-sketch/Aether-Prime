import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } from "discord.js";
import { applyButtonEmoji, getEmojiText } from "./emojis.js";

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
  const titleText = info.title || "Unknown Track";

  const embed = new EmbedBuilder()
    .setColor(isPaused ? 0xf59e0b : 0x7c3aed)
    .setDescription(
      [
        `${getEmojiText("music")} **MUSIC PANEL**`,
        "",
        info.uri ? `\`${titleText}\` ([Link](${info.uri}))` : `\`${titleText}\``,
        "",
        "👤 **Requested By**",
        track?.requester ? `<@${track.requester.id}>` : "`Autoplay / System`",
        "",
        "⏱️ **Music Duration**",
        `\`${formatDuration(info.length)}\``,
        "",
        "🎤 **Music Author**",
        `\`${info.author || "Unknown"}\``,
        "",
        "🎛️ **Modes**",
        `\`Loop: ${loopMode}\` \`Autoplay: ${autoplayOn ? "ON" : "OFF"}\` \`24/7: ${stay247On ? "ON" : "OFF"}\``,
      ].join("\n")
    )
    .setFooter({ text: "AetherPrime • Clean Player UI" });

  if (info.artworkUrl) {
    embed.setThumbnail(info.artworkUrl);
  }

  const row1 = new ActionRowBuilder().addComponents(
    applyButtonEmoji(
      new ButtonBuilder()
        .setCustomId("music_prev")
        .setStyle(ButtonStyle.Secondary),
      "prev",
      { iconOnly: true }
    ),
    applyButtonEmoji(
      new ButtonBuilder()
        .setCustomId("music_pause")
        .setStyle(isPaused ? ButtonStyle.Success : ButtonStyle.Secondary),
      isPaused ? "resume" : "pause",
      { iconOnly: true }
    ),
    applyButtonEmoji(
      new ButtonBuilder()
        .setCustomId("music_skip")
        .setStyle(ButtonStyle.Primary),
      "skip",
      { iconOnly: true }
    ),
    applyButtonEmoji(
      new ButtonBuilder()
        .setCustomId("music_stop")
        .setStyle(ButtonStyle.Danger),
      "stop",
      { iconOnly: true }
    )
  );

  const row2 = new ActionRowBuilder().addComponents(
    applyButtonEmoji(
      new ButtonBuilder()
        .setCustomId("music_loop")
        .setStyle(loopMode !== "off" ? ButtonStyle.Success : ButtonStyle.Secondary),
      "loop",
      { iconOnly: true }
    ),
    applyButtonEmoji(
      new ButtonBuilder()
        .setCustomId("music_autoplay")
        .setStyle(autoplayOn ? ButtonStyle.Success : ButtonStyle.Secondary),
      "autoplay",
      { iconOnly: true }
    ),
    applyButtonEmoji(
      new ButtonBuilder()
        .setCustomId("music_247")
        .setStyle(stay247On ? ButtonStyle.Success : ButtonStyle.Secondary),
      "stay247",
      { iconOnly: true }
    ),
    applyButtonEmoji(
      new ButtonBuilder()
        .setCustomId("music_vol_down")
        .setStyle(ButtonStyle.Secondary),
      "vol_down",
      { iconOnly: true }
    ),
    applyButtonEmoji(
      new ButtonBuilder()
        .setCustomId("music_vol_up")
        .setStyle(ButtonStyle.Secondary),
      "vol_up",
      { iconOnly: true }
    )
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
