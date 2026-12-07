import { buildNowPlayingPayload } from "../utils/playerUI.js";

export function registerLavalinkEvents(client) {
  const { lavalink, guildSettings } = client;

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
    const channel = client.channels.cache.get(player.textChannelId);
    if (!channel) return;

    const settings = guildSettings.get(player.guildId) || {
      autoplay: false,
      stay247: false,
    };

    const payload = buildNowPlayingPayload(player, track, settings);
    await channel.send(payload).catch(() => {});
  });

  lavalink.on("queueEnd", async (player, lastTrack) => {
    const settings = guildSettings.get(player.guildId) || {
      autoplay: false,
      stay247: false,
    };
    const channel = client.channels.cache.get(player.textChannelId);

    if (settings.autoplay && lastTrack?.info) {
      const query = lastTrack.info.author
        ? `${lastTrack.info.title} ${lastTrack.info.author} mix`
        : `${lastTrack.info.title} related`;

      const res = await player.search({ query }, lastTrack.requester || client.user);
      const nextTrack = res.tracks?.find(
        (t) => t.info.identifier !== lastTrack.info.identifier
      );

      if (nextTrack) {
        await player.queue.add(nextTrack);
        if (!player.playing && !player.paused) {
          await player.play();
        }
        return;
      }
    }

    if (channel) {
      await channel.send("Queue finished.").catch(() => {});
    }

    if (!settings.stay247) {
      await player.destroy();
    }
  });

  lavalink.on("playerDestroy", (player) => {
    const settings = guildSettings.get(player.guildId);
    if (settings?.stay247 && player.voiceChannelId && player.textChannelId) {
      const recreated = lavalink.createPlayer({
        guildId: player.guildId,
        voiceChannelId: player.voiceChannelId,
        textChannelId: player.textChannelId,
        selfDeaf: true,
      });
      recreated.connect();
    }
  });
}
