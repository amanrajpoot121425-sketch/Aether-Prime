import { buildNowPlayingPayload } from "../utils/playerUI.js";
import { recordPlayedTrack, saveState } from "../utils/storage.js";

async function reconnect247(client, player, settings) {
  if (!settings?.stay247 || !player?.guildId || !player?.voiceChannelId) return;
  const existing = client.lavalink.getPlayer(player.guildId);
  if (existing && existing.connected && existing.voiceChannelId === player.voiceChannelId) return;
  try {
    const target = existing || client.lavalink.createPlayer({ guildId: player.guildId, voiceChannelId: player.voiceChannelId, textChannelId: player.textChannelId, selfDeaf: true });
    target.voiceChannelId = player.voiceChannelId;
    if (player.textChannelId) target.textChannelId = player.textChannelId;
    if (!target.connected) await target.connect();
    console.log(`[24/7] Kept/reconnected bot in VC ${player.voiceChannelId} for guild ${player.guildId}`);
  } catch (err) {
    console.error("[24/7 Reconnect Error]:", err.message);
  }
}

export async function refreshNowPlayingMessage(client, player) {
  if (!player?.guildId || !player?.queue?.current) return;
  const msgRef = client.nowPlayingMessages?.get(player.guildId);
  if (!msgRef) return;
  const channel = client.channels.cache.get(msgRef.channelId);
  if (!channel) return;
  const settings = client.guildSettings?.get(player.guildId) || { autoplay: false, stay247: false };
  try {
    const msg = await channel.messages.fetch(msgRef.messageId);
    await msg.edit(buildNowPlayingPayload(player, player.queue.current, settings));
  } catch (err) {
    console.error("[NowPlaying Refresh Error]:", err.message);
  }
}

export function pushPreviousTrack(client, guildId, track) {
  if (!track?.info) return;
  if (!client.prevTracks) client.prevTracks = new Map();
  const list = client.prevTracks.get(guildId) || [];
  const top = list[list.length - 1];
  if (top?.info?.identifier === track.info.identifier) return;
  list.push(track);
  if (list.length > 20) list.shift();
  client.prevTracks.set(guildId, list);
}

export async function triggerAutoplayNext(client, player, lastTrack) {
  const guildId = player?.guildId;
  if (!guildId || !lastTrack?.info) return false;
  const cleanAuthor = (lastTrack.info.author || "").replace(/\s*-\s*Topic$/i, "").trim();
  const queries = cleanAuthor
    ? [`${cleanAuthor} official audio`, `${cleanAuthor} top songs`, `${lastTrack.info.title} similar song`]
    : [`${lastTrack.info.title} similar song`, `${lastTrack.info.title} mix`];
  const recentIds = new Set((client.prevTracks?.get(guildId) || []).map((t) => t?.info?.identifier).filter(Boolean));
  if (lastTrack.info.identifier) recentIds.add(lastTrack.info.identifier);
  let nextTrack = null;
  for (const q of queries) {
    const res = await player.search({ query: q }, lastTrack.requester || client.user).catch(() => null);
    const pool = (res?.tracks || []).filter((t) => t?.info?.identifier && !recentIds.has(t.info.identifier));
    if (pool.length > 0) {
      nextTrack = pool[Math.min(pool.length - 1, Math.floor(Math.random() * Math.min(pool.length, 4)))];
      break;
    }
  }
  if (!nextTrack) return false;
  console.log(`[Autoplay] Queuing similar track: ${nextTrack.info.title} — ${nextTrack.info.author}`);
  await player.queue.add(nextTrack);
  if (!player.playing) await player.play();
  return true;
}

export function registerLavalinkEvents(client) {
  const { lavalink, guildSettings, persistentState } = client;
  if (!client.nowPlayingMessages) client.nowPlayingMessages = new Map();
  if (!client.prevTracks) client.prevTracks = new Map();
  if (!client.lastPlayedTrack) client.lastPlayedTrack = new Map();

  lavalink.nodeManager.on("connect", (node) => console.log(`[Lavalink] Connected to node "${node.id}"`));
  lavalink.nodeManager.on("error", (node, error) => console.error(`[Lavalink] Node "${node.id}" error:`, error.message));
  lavalink.nodeManager.on("disconnect", (node, reason) => console.warn(`[Lavalink] Node "${node.id}" disconnected:`, reason));

  lavalink.on("trackStart", async (player, track) => {
    const prevCurrent = client.lastPlayedTrack.get(player.guildId);
    if (prevCurrent && prevCurrent.info?.identifier !== track?.info?.identifier) {
      pushPreviousTrack(client, player.guildId, prevCurrent);
    }
    client.lastPlayedTrack.set(player.guildId, track);
    if (persistentState) recordPlayedTrack(persistentState, player.guildId, track, track?.requester?.id);
    const channel = client.channels.cache.get(player.textChannelId);
    if (!channel) return;
    const settings = guildSettings.get(player.guildId) || { autoplay: false, stay247: false };
    const sent = await channel.send(buildNowPlayingPayload(player, track, settings)).catch(() => null);
    if (sent) client.nowPlayingMessages.set(player.guildId, { channelId: channel.id, messageId: sent.id });
  });

  lavalink.on("queueEnd", async (player, lastTrack) => {
    const settings = guildSettings.get(player.guildId) || { autoplay: false, stay247: false };
    const fallbackTrack = lastTrack || client.lastPlayedTrack.get(player.guildId);
    const channel = client.channels.cache.get(player.textChannelId);
    if (settings.autoplay && fallbackTrack?.info) {
      const started = await triggerAutoplayNext(client, player, fallbackTrack).catch((err) => {
        console.error("[Autoplay Error]:", err.message);
        return false;
      });
      if (started) return;
    }
    if (channel) await channel.send("Queue finished.").catch(() => {});
    if (settings.stay247) setTimeout(() => reconnect247(client, player, settings), 1000);
    else await player.destroy();
  });

  lavalink.on("playerDisconnect", (player, oldChannelId) => {
    const settings = guildSettings.get(player.guildId);
    if (settings?.stay247) {
      setTimeout(() => reconnect247(client, { guildId: player.guildId, voiceChannelId: player.voiceChannelId || oldChannelId, textChannelId: player.textChannelId }, settings), 1000);
    }
  });

  lavalink.on("playerDestroy", (player) => {
    client.nowPlayingMessages?.delete(player.guildId);
    const settings = guildSettings.get(player.guildId);
    if (settings?.stay247) setTimeout(() => reconnect247(client, player, settings), 1000);
    if (persistentState) saveState(persistentState);
  });
}
