async function applyFilterSafely(fm, fn) {
  try {
    await fn(fm);
  } catch (err) {
    console.warn("[Filter Fallback]:", err.message);
  }
}

export const FILTER_PRESETS = {
  off: {
    label: "None (Reset)",
    description: "Clear all active audio filters",
    apply: async (player) => {
      const fm = player.filterManager;
      if (typeof fm.clearFilters === "function") {
        await fm.clearFilters();
      } else if (typeof fm.resetFilters === "function") {
        await fm.resetFilters();
      } else {
        fm.filters = {};
        if (typeof fm.applyPlayerFilters === "function") {
          await fm.applyPlayerFilters();
        }
      }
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
      const fm = player.filterManager;
      await applyFilterSafely(fm, async () => {
        if (typeof fm.setTimescale === "function") await fm.setTimescale({ speed: 1.22, pitch: 1.22, rate: 1.0 });
        else if (typeof fm.toggleTimescale === "function") await fm.toggleTimescale({ speed: 1.22, pitch: 1.22, rate: 1.0 });
        else {
          fm.data = { ...(fm.data || {}), timescale: { speed: 1.22, pitch: 1.22, rate: 1.0 } };
          if (typeof fm.applyPlayerFilters === "function") await fm.applyPlayerFilters();
        }
      });
    },
  },
  vaporwave: {
    label: "Vaporwave",
    description: "Slower tempo and deeper pitch",
    apply: async (player) => {
      const fm = player.filterManager;
      await applyFilterSafely(fm, async () => {
        if (typeof fm.setTimescale === "function") await fm.setTimescale({ speed: 0.82, pitch: 0.85, rate: 1.0 });
        else if (typeof fm.toggleTimescale === "function") await fm.toggleTimescale({ speed: 0.82, pitch: 0.85, rate: 1.0 });
        else {
          fm.data = { ...(fm.data || {}), timescale: { speed: 0.82, pitch: 0.85, rate: 1.0 } };
          if (typeof fm.applyPlayerFilters === "function") await fm.applyPlayerFilters();
        }
      });
    },
  },
  "8d": {
    label: "8D Audio",
    description: "Rotating spatial stereo effect",
    apply: async (player) => {
      const fm = player.filterManager;
      await applyFilterSafely(fm, async () => {
        if (typeof fm.toggleRotation === "function") await fm.toggleRotation({ rotationHz: 0.2 });
        else if (typeof fm.setRotation === "function") await fm.setRotation({ rotationHz: 0.2 });
        else {
          fm.data = { ...(fm.data || {}), rotation: { rotationHz: 0.2 } };
          if (typeof fm.applyPlayerFilters === "function") await fm.applyPlayerFilters();
        }
      });
    },
  },
};
