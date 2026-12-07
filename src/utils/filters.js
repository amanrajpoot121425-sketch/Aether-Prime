export const FILTER_PRESETS = {
  off: {
    label: "None (Reset)",
    description: "Clear all active audio filters",
    apply: async (player) => {
      await player.filterManager.resetFilters();
    },
  },
  bassboost: {
    label: "Bass Boost",
    description: "Boost low-end frequencies",
    apply: async (player) => {
      await player.filterManager.setEQ([
        { band: 0, gain: 0.35 },
        { band: 1, gain: 0.25 },
        { band: 2, gain: 0.15 },
        { band: 3, gain: 0.05 },
      ]);
    },
  },
  nightcore: {
    label: "Nightcore",
    description: "Faster tempo and higher pitch",
    apply: async (player) => {
      await player.filterManager.setTimescale({
        speed: 1.22,
        pitch: 1.22,
        rate: 1.0,
      });
    },
  },
  vaporwave: {
    label: "Vaporwave",
    description: "Slower tempo and deeper pitch",
    apply: async (player) => {
      await player.filterManager.setTimescale({
        speed: 0.82,
        pitch: 0.85,
        rate: 1.0,
      });
    },
  },
  "8d": {
    label: "8D Audio",
    description: "Rotating spatial stereo effect",
    apply: async (player) => {
      await player.filterManager.setRotation({
        rotationHz: 0.2,
      });
    },
  },
};
