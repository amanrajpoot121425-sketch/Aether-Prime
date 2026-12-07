import { ActivityType } from "discord.js";
import { buildNowPlayingPayload } from "../utils/playerUI.js";
import { recordPlayedTrack, saveState } from "../utils/storage.js";

const autoplayLocks = new Set();

export async function reconnect247(client, player, settings) {
  const guildId = player?.guildId;
  const voiceChannelId = player?.voiceChannelId;
  const textChannelId = player?.textChannelId;
  if (!settings?.stay247 || !guildId || !voiceChannelId) return;

  try {
    let target = client.lavalink.getPlayer(guildId);
    if (!target) {
      target = client.lavalink.createPlayer({
        guildId,
        voiceChannelId,
        textChannelId,
        selfDeaf: true,
      });
    } else {
      target.voiceChannelId = voiceChannelId;
      if (textChannelId) target.textChannelId = textChannelId;
    }

    if (typeof target.connect === "function") {
      await target.connect({ force: true }).catch(async () => {
        await target.connect();
      });
    }
    console.log(`[24/7] Active in VC ${voiceChannelId} for guild ${guildId}`);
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

  const settings = client.guildSettings?.get(player.guildId) || {
    autoplay: false,
    stay247: false,
  };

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

export async function findSimilarAutoplayTrack(client, player, lastTrack) {
  const guildId = player?.guildId;
  if (!guildId || !lastTrack?.info) return null;

  const title = (lastTrack.info.title || "").replace(/\(.*?\)|\[.*?\]/g, "").trim();
  const cleanAuthor = (lastTrack.info.author || "").replace(/\s*-\s*Topic$/i, "").trim();

  const queries = [];
  if (cleanAuthor && title) queries.push(`${title} ${cleanAuthor} official audio`);
  if (cleanAuthor) queries.push(`${cleanAuthor} popular songs`);
  if (title) queries.push(`${title} similar song`);

  const recentIds = new Set(
    (client.prevTracks?.get(guildId) || []).map((t) => t?.info?.identifier).filter(Boolean)
  );
  if (lastTrack.info.identifier) recentIds.add(lastTrack.info.identifier);

  for (const q of queries) {
    const res = await player.search({ query: q }, lastTrack.requester || client.user).catch(() => null);
    const pool = (res?.tracks || []).filter(
      (t) => t?.info?.identifier && !recentIds.has(t.info.identifier)
    );
    if (pool.length > 0) {
      const idx = Math.floor(Math.random() * Math.min(pool.length, 3));
      return pool[idx];
    }
  }
  return null;
}

export async function triggerAutoplayNext(client, player, lastTrack) {
  const guildId = player?.guildId;
  if (!guildId || !lastTrack?.info) return false;
  if (autoplayLocks.has(guildId)) return false;
  autoplayLocks.add(guildId);

  try {
    const nextTrack = await findSimilarAutoplayTrack(client, player, lastTrack);
    if (!nextTrack) {
      console.warn(`[Autoplay] No similar track found for "${lastTrack.info.title}"`);
      return false;
    }

    console.log(`[Autoplay] Playing similar track: ${nextTrack.info.title} — ${nextTrack.info.author}`);
    if (player.voiceChannelId && !player.connected && typeof player.connect === "function") {
      await player.connect({ force: true }).catch(async () => {
        await player.connect();
      });
    }

    await player.queue.add(nextTrack);
    if (typeof player.play === "function") {
      await player.play({ track: nextTrack }).catch(async () => {
        await player.play();
      });
    }
    return true;
  } catch (err) {
    console.error("[Autoplay Play Error]:", err.message);
    return false;
  } finally {
    setTimeout(() => autoplayLocks.delete(guildId), 1500);
  }
}

export function registerLavalinkEvents(client) {
  const { lavalink, guildSettings, persistentState } = client;
  if (!client.nowPlayingMessages) client.nowPlayingMessages = new Map();
  if (!client.prevTracks) client.prevTracks = new Map();
  if (!client.lastPlayedTrack) client.lastPlayedTrack = new Map();

  lavalink.nodeManager.on("connect", (node) => {
    console.log(`[Lavalink] Connected to node "${node.id}"`);
  });

  lavalink.nodeManager.on("error", (node, error) => {
    console.error(`[Lavalink] Node "${node.id}" error:`, error.message);
  });

  lavalink.nodeManager.on("disconnect", (node, reason) => {
    console.warn(`[Lavalink] Node "${node.id}" disconnected:`, reason);
  });

  lavalink.on("trackStart", async (player, track) => {
    try {
      const title = track?.info?.title;
      if (title && client.user) {
        client.user.setActivity({
          name: title.slice(0, 120),
          type: ActivityType.Listening,
        });
      }
    } catch {}

    const prevCurrent = client.lastPlayedTrack.get(player.guildId);
    if (prevCurrent && prevCurrent.info?.identifier !== track?.info?.identifier) {
      pushPreviousTrack(client, player.guildId, prevCurrent);
    }
    client.lastPlayedTrack.set(player.guildId, track);

    if (persistentState) {
      recordPlayedTrack(persistentState, player.guildId, track, track?.requester?.id);
    }

    const channel = client.channels.cache.get(player.textChannelId);
    if (!channel) return;

    const settings = guildSettings.get(player.guildId) || {
      autoplay: false,
      stay247: false,
    };

    const payload = buildNowPlayingPayload(player, track, settings);
    const sent = await channel.send(payload).catch((err) => { console.error("[NowPlaying] Failed to send player payload:", err); return null; });
    if (sent) {
      client.nowPlayingMessages.set(player.guildId, {
        channelId: channel.id,
        messageId: sent.id,
      });
    }
  });

  lavalink.on("queueEnd", async (player, lastTrack) => {
    const settings = guildSettings.get(player.guildId) || {
      autoplay: false,
      stay247: false,
    };
    const fallbackTrack = lastTrack || client.lastPlayedTrack.get(player.guildId);
    const channel = client.channels.cache.get(player.textChannelId);

    if (settings.autoplay && fallbackTrack?.info) {
      const started = await triggerAutoplayNext(client, player, fallbackTrack);
      if (started) return;
    }

    if (channel) {
      await channel.send("Queue finished.").catch(() => {});
    }

    if (settings.stay247) {
      setTimeout(() => reconnect247(client, player, settings), 1000);
    } else if (typeof player.destroy === "function") {
      await player.destroy().catch(() => {});
    }
  });

  lavalink.on("playerDisconnect", (player, oldChannelId) => {
    const settings = guildSettings.get(player.guildId);
    if (settings?.stay247) {
      setTimeout(
        () =>
          reconnect247(
            client,
            {
              guildId: player.guildId,
              voiceChannelId: player.voiceChannelId || oldChannelId,
              textChannelId: player.textChannelId,
            },
            settings
          ),
        1000
      );
    }
  });

  lavalink.on("playerDestroy", (player) => {
    try {
      const hasActivePlayer = [...(client.lavalink?.players?.values() || [])].some(
        (p) => p.guildId !== player.guildId && p.playing
      );
      if (!hasActivePlayer && client.user) {
        client.user.setActivity(null);
      }
    } catch {}

    client.nowPlayingMessages?.delete(player.guildId);
    const settings = guildSettings.get(player.guildId);
    if (settings?.stay247) {
      setTimeout(() => reconnect247(client, player, settings), 1000);
    }
    if (persistentState) {
      saveState(persistentState);
    }
  });
}
