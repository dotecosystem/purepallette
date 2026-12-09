/* Pure Palette — default site content. Used as the starting point in the admin app
   and merged under whatever is saved in Supabase, so the site never renders blank. */
window.PP_DEFAULTS = {
  seo: {
    title: "Pure Palette | Housekeeping Services",
    description: "Pure Palette Housekeeping Services — thoughtful care for homes and workspaces across Pathanamthitta, Chengannur, Kozhencherry, Pandalam, Thiruvalla, Konni and Adoor."
  },
  brand: {
    logo: "pure-palette-logo.jpg",
    logo_alt: "Pure Palette — Housekeeping Services",
    name_1: "Pure", name_2: "Palette",
    tagline: "Where Purity Meets Perfection.",
    copyright_name: "Pure Palette",
    credit: "DOT Ecosystem"
  },
  announce: { enabled: false, text: "", link_text: "", link_url: "" },
  nav: { cta: "Book a service", home: "Home", services: "Services", about: "About", why: "Why Us", gallery: "Gallery", contact: "Contact" },
  footer: { services: "Services", about: "About", locations: "Locations", contact: "Contact" },
  welcome: { pre: "Welcome to", name: "Pure Palette" },
  hero: {
    eyebrow: "HOUSEKEEPING SERVICES",
    title: "Where purity meets", title_em: "perfection.", title_br: false,
    lead: "A fresher space. A lighter feeling. Thoughtful housekeeping and cleaning care for the places that matter most.",
    cta1: "Explore our services", cta2: "Talk to our team", scroll_hint: "SCROLL TO EXPLORE",
    image: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=85",
    image_alt: "Beautiful, fresh and welcoming living space",
    note_title: "Care in every detail", note_sub: "Fresh spaces, happier places."
  },
  intro: {
    eyebrow: "A FRESHER WAY TO LIVE",
    title: "More than clean.", title_em: "A feeling of fresh.", title_br: true,
    text: "From everyday upkeep to detailed cleaning, we help make your home and workplace feel cared for, comfortable and beautifully refreshed."
  },
  services: {
    eyebrow: "PURE PALETTE · OUR SERVICES",
    title: "Care for every kind", title_em: "of space.", title_br: false,
    text: "A considered range of cleaning and care services to help your home and workplace feel fresh, comfortable and beautifully looked after.",
    items: [
      { icon: "⌂", title: "Residential Cleaning", text: "Thoughtful cleaning for everyday comfort at home." },
      { icon: "▤", title: "Commercial Cleaning", text: "Fresh, welcoming workspaces for teams and visitors." },
      { icon: "✧", title: "Deep Cleaning", text: "A detailed refresh for the spaces that need extra care." },
      { icon: "⌁", title: "Post Construction Cleaning", text: "Clear away the dust and make your new space shine." },
      { icon: "▱", title: "Sofa Shampoo Wash", text: "Refresh upholstery and bring a cleaner feel to seating." },
      { icon: "♧", title: "Water Tank Cleaning", text: "Care-focused cleaning to help maintain water storage hygiene." },
      { icon: "▦", title: "Interlock / Pressure Washing", text: "Lift outdoor dirt from paths, paving and exterior surfaces." },
      { icon: "⚒", title: "Painting, Electrical & Plumbing Works", text: "Helpful home-maintenance services for a well-kept space." }
    ],
    cta_text: "Not sure what your space needs?", cta_button: "Let's discuss"
  },
  about: {
    image: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=1100&q=85",
    image_alt: "Professional cleaning and housekeeping care",
    stamp: "PURE\nCARE ✦",
    eyebrow: "A LITTLE ABOUT US",
    title: "Clean spaces.", title_em: "Considered care.", title_br: true,
    p1: "At Pure Palette, we believe a cared-for space can make everyday life feel lighter. Our approach is thoughtful, detail-minded and centred on helping spaces look and feel their best.",
    p2: "From the first conversation to the finishing touches, we aim to make the experience clear, respectful and dependable.",
    link: "Get to know us"
  },
  why: {
    eyebrow: "THE PURE PALETTE DIFFERENCE",
    title: "Care you can see.", title_em: "Confidence you can feel.", title_br: true,
    text: "Small details can make a meaningful difference. Here is what guides the way we work.",
    items: [
      { title: "We listen first", text: "We begin by understanding your space, priorities and expectations." },
      { title: "We plan with care", text: "We focus on the service your space needs and communicate the next steps." },
      { title: "We respect your space", text: "We approach every home and workplace with care and consideration." },
      { title: "We value the finish", text: "We pay attention to the final details that help a space feel refreshed." }
    ]
  },
  gallery: {
    eyebrow: "A LOOK AT FRESHER SPACES",
    title: "Spaces refreshed.", title_em: "Care in every detail.", title_br: true,
    text: "A little inspiration for a fresher space. Explore bright, calm and thoughtfully cared-for interiors.",
    items: [
      { image: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1200&q=85", alt: "Elegant bright living room", caption: "Living spaces" },
      { image: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=800&q=85", alt: "Minimal modern interior", caption: "Thoughtful details" },
      { image: "https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=800&q=85", alt: "Fresh home interior", caption: "Fresh homes" },
      { image: "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=800&q=85", alt: "Bright professional workspace", caption: "Workspaces" }
    ],
    note: "Gallery images are illustrative sample photographs. Replace with Pure Palette's own completed-work photos when available."
  },
  locations: {
    eyebrow: "WHERE WE SERVE",
    title: "Bringing freshness", title_em: "closer to you.", title_br: false,
    text: "Contact our team to enquire about housekeeping services in your area.",
    items: ["Pathanamthitta", "Chengannur", "Kozhencherry", "Pandalam", "Thiruvalla", "Konni", "Adoor"]
  },
  contact: {
    eyebrow: "LET'S CONNECT",
    title: "Your fresh start", title_em: "begins with hello.", title_br: true,
    text: "Good care begins with a conversation. Reach out and tell us a little about the space you would like us to refresh.",
    phones_label: "CONTACT US",
    phones: ["92490 43858", "70254 00614"],
    whatsapp: "9249043858",
    wa_message_card: "Hello Pure Palette, I would like to know your services.",
    wa_message_float: "Hello Pure Palette, I would like to enquire about your housekeeping services.",
    instagram: "https://www.instagram.com/_purepalette_26/",
    email: "purepalette26@gmail.com",
    card_eyebrow: "PURE PALETTE",
    card_title: "Let's make your space shine.",
    card_bottom: "We look forward to hearing from you.",
    form_title: "Send us an enquiry",
    form_intro: "Share a few details and our team will get back to you.",
    form_button: "Send enquiry",
    form_success: "Thank you! Your enquiry has been received. Our team will contact you soon."
  },
  closing: {
    eyebrow: "PURE PALETTE HOUSEKEEPING SERVICES",
    title: "A little more care.", title_em: "A lot more freshness.", title_br: true
  }
};
