export const BACKGROUND_CATEGORIES = [
  'Classic',
  'Nature',
  'Minimal',
  'Dark',
  'Architecture',
  'Space'
];

export const BACKGROUNDS = [
  // Classic (100% offline CSS gradients / radial stages)
  {
    id: 'sepia-book-classic',
    name: 'Vintage Sepia Book',
    category: 'Classic',
    type: 'css',
    bookMode: 'classic',
    value: 'radial-gradient(ellipse 88% 72% at 50% 48%, #342116 0%, #1c120b 60%, #0e0805 100%)',
    previewStyle: 'linear-gradient(90deg, #e7d8b9 0%, #f4ead5 42%, #cbb894 50%, #f4ead5 58%, #e7d8b9 100%)',
    fallbackColor: '#1a110b',
    isDark: true
  },
  {
    id: 'sepia-folio-modern',
    name: 'Archival Sepia Folio',
    category: 'Classic',
    type: 'css',
    bookMode: 'folio',
    value: 'radial-gradient(ellipse 88% 72% at 50% 46%, #2c2824 0%, #1b1917 62%, #11100f 100%)',
    previewStyle: 'linear-gradient(90deg, #dfd1b4 0%, #efe5cf 42%, #c9b998 50%, #efe5cf 58%, #dfd1b4 100%)',
    fallbackColor: '#1b1917',
    isDark: true
  },
  {
    id: 'snow-leopard-aurora',
    name: 'Snow Leopard Aurora 4K',
    category: 'Classic',
    type: 'css',
    value: [
      'radial-gradient(1.5px 1.5px at 12% 18%, rgba(255,255,255,0.85) 50%, transparent 100%)',
      'radial-gradient(1px 1px at 26% 11%, rgba(216,232,255,0.75) 50%, transparent 100%)',
      'radial-gradient(1.5px 1.5px at 41% 24%, rgba(255,255,255,0.7) 50%, transparent 100%)',
      'radial-gradient(1px 1px at 63% 14%, rgba(236,242,255,0.85) 50%, transparent 100%)',
      'radial-gradient(1.5px 1.5px at 78% 22%, rgba(255,255,255,0.75) 50%, transparent 100%)',
      'radial-gradient(1px 1px at 88% 9%, rgba(224,236,255,0.8) 50%, transparent 100%)',
      'radial-gradient(1px 1px at 19% 46%, rgba(255,255,255,0.55) 50%, transparent 100%)',
      'radial-gradient(1.5px 1.5px at 84% 48%, rgba(255,255,255,0.6) 50%, transparent 100%)',
      'radial-gradient(ellipse 95% 42% at 64% 44%, rgba(255, 64, 180, 0.52) 0%, rgba(168, 85, 247, 0.34) 38%, transparent 72%)',
      'radial-gradient(ellipse 80% 48% at 28% 36%, rgba(56, 189, 248, 0.42) 0%, rgba(79, 70, 229, 0.36) 44%, transparent 74%)',
      'radial-gradient(ellipse 75% 40% at 52% 62%, rgba(192, 38, 211, 0.44) 0%, rgba(109, 40, 217, 0.28) 45%, transparent 75%)',
      'radial-gradient(ellipse 65% 32% at 80% 72%, rgba(37, 99, 235, 0.45) 0%, transparent 70%)',
      'linear-gradient(142deg, #06081a 0%, #160c38 30%, #2a104e 52%, #131b4a 76%, #050714 100%)'
    ].join(', '),
    previewStyle: 'radial-gradient(ellipse at 65% 40%, rgba(255, 64, 180, 0.62) 0%, transparent 62%), radial-gradient(ellipse at 28% 34%, rgba(56, 189, 248, 0.5) 0%, transparent 62%), linear-gradient(142deg, #06081a 0%, #2a104e 52%, #0d1b4a 100%)',
    fallbackColor: '#0c0824',
    isDark: true
  },
  {
    id: 'safari-4-classic',
    name: 'Safari 4.x New Tab',
    category: 'Classic',
    type: 'css',
    value: [
      'radial-gradient(ellipse 92% 46% at 50% 34%, rgba(112, 118, 128, 0.42) 0%, rgba(44, 48, 56, 0.24) 48%, transparent 74%)',
      'linear-gradient(to bottom, #1f2228 0%, #16181d 48%, #0d0f13 78%, #050608 100%)'
    ].join(', '),
    previewStyle: 'radial-gradient(ellipse at 50% 32%, #59606b 0%, #1a1d22 58%, #0a0b0d 72%), linear-gradient(to bottom, #1e2126 0%, #1e2126 68%, #08090b 100%)',
    fallbackColor: '#0e1014',
    isDark: true
  },
  {
    id: 'classic-safari',
    name: 'Safari Classic Stage',
    category: 'Classic',
    type: 'css',
    value: 'radial-gradient(ellipse 90% 65% at 50% 42%, #2c3138 0%, #121519 62%, #08090b 100%)',
    previewStyle: 'radial-gradient(ellipse at 50% 40%, #3a404a 0%, #121519 75%, #07080a 100%)',
    fallbackColor: '#0c0e12',
    isDark: true
  },
  {
    id: 'midnight-obsidian',
    name: 'Midnight Obsidian',
    category: 'Classic',
    type: 'css',
    value: 'linear-gradient(155deg, #0d1117 0%, #161b26 48%, #090b10 100%)',
    previewStyle: 'linear-gradient(155deg, #0d1117 0%, #1c2434 50%, #090b10 100%)',
    fallbackColor: '#0d1117',
    isDark: true
  },
  {
    id: 'sonoma-dusk',
    name: 'Sonoma Dusk',
    category: 'Classic',
    type: 'css',
    value: 'radial-gradient(circle at 20% 20%, #3b2d54 0%, transparent 55%), radial-gradient(circle at 82% 75%, #19425a 0%, transparent 55%), linear-gradient(160deg, #121324 0%, #0c1824 100%)',
    previewStyle: 'linear-gradient(135deg, #3b2d54 0%, #19425a 60%, #0c1824 100%)',
    fallbackColor: '#121324',
    isDark: true
  },
  {
    id: 'monterey-aurora',
    name: 'Monterey Aurora',
    category: 'Classic',
    type: 'css',
    value: 'radial-gradient(ellipse at 70% 20%, rgba(72, 149, 239, 0.35) 0%, transparent 52%), radial-gradient(ellipse at 25% 80%, rgba(114, 9, 183, 0.32) 0%, transparent 52%), linear-gradient(170deg, #0b1020 0%, #111b33 100%)',
    previewStyle: 'linear-gradient(135deg, #1b2d5e 0%, #4895ef 52%, #7209b7 100%)',
    fallbackColor: '#0b1020',
    isDark: true
  },
  {
    id: 'deep-slate',
    name: 'Deep Slate Linen',
    category: 'Classic',
    type: 'css',
    value: 'radial-gradient(circle at 50% 25%, #2b3440 0%, #171c23 70%, #0f1318 100%)',
    previewStyle: 'radial-gradient(circle at 50% 30%, #323c4a 0%, #141920 100%)',
    fallbackColor: '#171c23',
    isDark: true
  },
  {
    id: 'warm-carbon',
    name: 'Warm Graphite',
    category: 'Classic',
    type: 'css',
    value: 'linear-gradient(160deg, #1f1d1b 0%, #2a2623 45%, #121110 100%)',
    previewStyle: 'linear-gradient(160deg, #2c2825 0%, #181614 100%)',
    fallbackColor: '#1a1816',
    isDark: true
  },

  // Nature
  {
    id: 'nature-yosemite',
    name: 'Yosemite Dawn',
    category: 'Nature',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1426604966848-d7adac402bff?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1426604966848-d7adac402bff?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#1a2721',
    isDark: true
  },
  {
    id: 'nature-alpine',
    name: 'Alpine Mist',
    category: 'Nature',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#1d2b36',
    isDark: true
  },
  {
    id: 'nature-ocean',
    name: 'Big Sur Coast',
    category: 'Nature',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#1e3545',
    isDark: true
  },
  {
    id: 'nature-forest',
    name: 'Redwood Canopy',
    category: 'Nature',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#142218',
    isDark: true
  },

  // Minimal
  {
    id: 'minimal-dunes',
    name: 'Mojave Dunes',
    category: 'Minimal',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1509316785289-025f5b846b35?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1509316785289-025f5b846b35?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#2e241b',
    isDark: true
  },
  {
    id: 'minimal-waves',
    name: 'Silken Horizon',
    category: 'Minimal',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#162836',
    isDark: true
  },
  {
    id: 'minimal-abstract',
    name: 'Frosted Curves',
    category: 'Minimal',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1557682250-33bd709cbe85?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1557682250-33bd709cbe85?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#241838',
    isDark: true
  },

  // Dark
  {
    id: 'dark-peaks',
    name: 'Obsidian Peaks',
    category: 'Dark',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#0b101b',
    isDark: true
  },
  {
    id: 'dark-rain',
    name: 'Nocturne Glass',
    category: 'Dark',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1515694346937-94d85e41e6f0?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1515694346937-94d85e41e6f0?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#11161d',
    isDark: true
  },
  {
    id: 'dark-aurora',
    name: 'Arctic Night',
    category: 'Dark',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#09151c',
    isDark: true
  },

  // Architecture
  {
    id: 'arch-minimal',
    name: 'Concrete Light',
    category: 'Architecture',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#25272b',
    isDark: true
  },
  {
    id: 'arch-tokyo',
    name: 'Tokyo Twilight',
    category: 'Architecture',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#141724',
    isDark: true
  },
  {
    id: 'arch-glass',
    name: 'Glass Pavilion',
    category: 'Architecture',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#16202a',
    isDark: true
  },

  // Space
  {
    id: 'space-nebula',
    name: 'Carina Nebula',
    category: 'Space',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#0e0b1a',
    isDark: true
  },
  {
    id: 'space-milkyway',
    name: 'Deep Milky Way',
    category: 'Space',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#090d16',
    isDark: true
  },
  {
    id: 'space-earth',
    name: 'Orbital Horizon',
    category: 'Space',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=2400&q=80',
    thumbUrl: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=400&q=70',
    fallbackColor: '#071220',
    isDark: true
  }
];

export function getBackgroundById(id) {
  return BACKGROUNDS.find((bg) => bg.id === id) || BACKGROUNDS[0];
}
