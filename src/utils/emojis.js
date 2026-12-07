const RAW_EMOJIS = {
  pause:    { id: "1579608017312292955", name: "Pause",      animated: false, fallback: "⏸️" },
  resume:   { id: "1579607805831155892", name: "Play",       animated: false, fallback: "▶️" },
  skip:     { id: "1579608230424744037", name: "Forward",    animated: false, fallback: "⏭️" },
  prev:     { id: "1579608287081533440", name: "Backward",   animated: false, fallback: "⏮️" },
  loop:     { id: "1579608955603390494", name: "Loop",       animated: false, fallback: "🔁" },
  autoplay: { id: "1579608418866696192", name: "Autoplay",   animated: false, fallback: "✨" },
  stay247:  { id: "1579610290033528882", name: "247",        animated: false, fallback: "🌙" },
  stop:     { id: "1579608626485160983", name: "Stop",       animated: false, fallback: "⏹️" },
  music:    { id: "1579610590320525385", name: "Nowplaying", animated: false, fallback: "🎵" },
  ping:     { id: "1579610787910262976", name: "Ping",       animated: false, fallback: "⚡" },
  help:     { id: "1579611118941380800", name: "Help",       animated: false, fallback: "✦" },
};

export function getEmojiText(key) {
  const item = RAW_EMOJIS[key];
  if (!item) return "";
  if (item.id && item.id !== "0") {
    return item.animated ? `<a:${item.name}:${item.id}>` : `<:${item.name}:${item.id}>`;
  }
  return item.fallback;
}

export function applyButtonEmoji(button, key, { iconOnly = true, fallbackLabel = "" } = {}) {
  const item = RAW_EMOJIS[key];
  if (item && item.id && item.id !== "0") {
    button.setEmoji({
      id: item.id,
      name: item.name,
      animated: Boolean(item.animated),
    });
    if (!iconOnly && fallbackLabel) {
      button.setLabel(fallbackLabel);
    }
    return button;
  }
  if (item?.fallback) {
    button.setEmoji(item.fallback);
  }
  if (!iconOnly && fallbackLabel) {
    button.setLabel(fallbackLabel);
  }
  return button;
}
