// The single list of everything on the website that the owner can change.
//
// The build step writes each default into the page HTML (so pages work and
// rank without JavaScript). The site then swaps in whatever the owner saved
// in admin. The admin panel builds its forms from this same list. To make a
// new piece of text or a new image editable: add a line here, then mark the
// element in the page with data-c="key" (text) or data-img="key" (image).
//
// type: "text" one line, "long" paragraph(s), "image" a photo, "link" a web address.
(function (root) {
  const groups = [
    { id: "shop", label: "Shop details", hint: "Contact details used across the website, the footer and the enquiry buttons." },
    { id: "home", label: "Home page" },
    { id: "about", label: "About page" },
    { id: "collections", label: "Collections pages" },
    { id: "lookbook", label: "Lookbook page" },
    { id: "gallery", label: "Gallery page" },
    { id: "contact", label: "Contact page" },
    { id: "book", label: "Book page" },
    { id: "footer", label: "Footer" },
    { id: "seo", label: "Search engine text", hint: "The title and description Google shows for each page." },
  ];

  const f = (group, key, label, def, type = "text", max) => ({ group, key, label, default: def, type, max: max || (type === "long" ? 1200 : 160) });

  const fields = [
    // ---- shop details
    f("shop", "business_name", "Business name", "JOR", "text", 60),
    f("shop", "tagline", "Short line about the business", "Jewellery on rent for weddings, celebrations and events in Barabanki.", "text", 200),
    f("shop", "whatsapp", "WhatsApp number", "", "text", 20),
    f("shop", "phone", "Phone number", "", "text", 30),
    f("shop", "email", "Email address", "", "text", 120),
    f("shop", "address", "Shop address", "", "long", 300),
    f("shop", "hours", "Opening hours", "", "text", 120),
    f("shop", "instagram", "Instagram username", "", "text", 40),
    f("shop", "facebook", "Facebook page link", "", "link", 200),
    f("shop", "youtube", "YouTube channel link", "", "link", 200),
    f("shop", "map_embed", "Google Maps embed link", "", "link", 600),
    f("shop", "rental_terms", "Rental terms", "", "long", 1500),

    // ---- home
    f("home", "home.hero_image", "Hero photo", "", "image"),
    f("home", "home.hero_eyebrow", "Line above the headline", "Jewellery on rent, Barabanki"),
    f("home", "home.hero_title", "Headline", "Adorning every occasion. Effortlessly.", "text", 90),
    f("home", "home.hero_text", "Headline paragraph", "Statement jewellery for weddings, celebrations and events. Choose your pieces, wear them on the day, and leave the keeping to us.", "long", 300),
    f("home", "home.hero_cta1", "First button", "Explore collections", "text", 30),
    f("home", "home.hero_cta2", "Second button", "Book for your event", "text", 30),
    f("home", "home.intro_title", "Introduction heading", "Jewellery for the day, not for the cupboard.", "text", 90),
    f("home", "home.intro_text", "Introduction text", "Imitation jewellery made to be seen at your wedding, sangeet, engagement or festival. You wear the look you imagined, without buying a set you may wear once.", "long", 500),
    f("home", "home.intro_image", "Introduction photo", "", "image"),
    f("home", "home.collections_title", "Collections heading", "The collections", "text", 60),
    f("home", "home.collections_text", "Collections text", "Browse by the kind of piece you are looking for.", "text", 200),
    f("home", "home.featured_title", "Featured pieces heading", "Pieces we are showing now", "text", 60),
    f("home", "home.featured_text", "Featured pieces text", "A few of the pieces available to rent.", "text", 200),
    f("home", "home.why_title", "Why choose us heading", "Why rent from us", "text", 60),
    f("home", "home.why1_title", "Reason 1 title", "Statement looks", "text", 40),
    f("home", "home.why1_text", "Reason 1 text", "Bold bridal and occasion sets that photograph well and feel special to wear.", "long", 220),
    f("home", "home.why2_title", "Reason 2 title", "No ownership overhead", "text", 40),
    f("home", "home.why2_text", "Reason 2 text", "Rent the set for your event. No storing, no insuring, no repeat of the same piece.", "long", 220),
    f("home", "home.why3_title", "Reason 3 title", "Styled with you", "text", 40),
    f("home", "home.why3_text", "Reason 3 text", "Tell us the outfit and the occasion, and we will help you put the pieces together.", "long", 220),
    f("home", "home.how_title", "How it works heading", "How renting works", "text", 60),
    f("home", "home.step1_title", "Step 1 title", "Choose your pieces", "text", 40),
    f("home", "home.step1_text", "Step 1 text", "Look through the collections and note the pieces you like.", "long", 200),
    f("home", "home.step2_title", "Step 2 title", "Tell us your date", "text", 40),
    f("home", "home.step2_text", "Step 2 text", "Send an enquiry with your event date. We confirm what is free.", "long", 200),
    f("home", "home.step3_title", "Step 3 title", "Wear it, return it", "text", 40),
    f("home", "home.step3_text", "Step 3 text", "The terms for collection and return are shared with you when you book.", "long", 200),
    f("home", "home.testimonials_title", "Client words heading", "Kind words", "text", 60),
    f("home", "home.cta_title", "Closing heading", "Planning an occasion?", "text", 70),
    f("home", "home.cta_text", "Closing text", "Tell us the date and the look you have in mind. We will come back to you with what is available.", "long", 260),
    f("home", "home.cta_button", "Closing button", "Book for your event", "text", 30),

    // ---- about
    f("about", "about.hero_image", "Header photo", "", "image"),
    f("about", "about.hero_title", "Page heading", "A jewellery house for the occasions that matter.", "text", 100),
    f("about", "about.hero_text", "Page introduction", "JOR rents statement jewellery to families and individuals in Barabanki, Uttar Pradesh.", "long", 300),
    f("about", "about.story_title", "Our story heading", "Our story", "text", 60),
    f("about", "about.story_text", "Our story", "JOR, Jewellery On Rent, began in Barabanki with a simple idea: the jewellery for a celebration should be a joy to choose, not a cost to carry afterwards.\n\nWe offer imitation and duplicate jewellery for weddings, engagements, festivals and parties, so you can dress the occasion fully and let the pieces go back when it is over.", "long", 1500),
    f("about", "about.story_image", "Our story photo", "", "image"),
    f("about", "about.philosophy_title", "Philosophy heading", "What we believe", "text", 60),
    f("about", "about.philosophy_text", "Philosophy", "Statement jewellery should be within reach of every celebration. Renting lets you wear something remarkable for the day without the weight of owning it.", "long", 600),
    f("about", "about.approach_title", "Approach heading", "How we work", "text", 60),
    f("about", "about.approach1_title", "Approach 1 title", "Styling", "text", 40),
    f("about", "about.approach1_text", "Approach 1 text", "We help you match pieces to your outfit, the occasion and the way you want to look.", "long", 240),
    f("about", "about.approach2_title", "Approach 2 title", "Care", "text", 40),
    f("about", "about.approach2_text", "Approach 2 text", "Every piece is checked and cleaned before it goes out, and again when it comes back.", "long", 240),
    f("about", "about.approach3_title", "Approach 3 title", "Events", "text", 40),
    f("about", "about.approach3_text", "Approach 3 text", "Whether it is one necklace or a full set for a wedding party, we plan the rental around your date.", "long", 240),
    f("about", "about.values_title", "Values heading", "What guides us", "text", 60),
    f("about", "about.value1_title", "Value 1 title", "Elegance", "text", 40),
    f("about", "about.value1_text", "Value 1 text", "Pieces chosen for how they look and sit when worn.", "long", 160),
    f("about", "about.value2_title", "Value 2 title", "Honesty", "text", 40),
    f("about", "about.value2_text", "Value 2 text", "Clear terms and clear availability, with no surprises.", "long", 160),
    f("about", "about.value3_title", "Value 3 title", "Attention", "text", 40),
    f("about", "about.value3_text", "Value 3 text", "Each enquiry is answered personally.", "long", 160),
    f("about", "about.team_title", "Team heading (leave empty to hide the team section)", "", "text", 60),
    f("about", "about.team_text", "Team text", "", "long", 800),
    f("about", "about.team_image", "Team photo", "", "image"),
    f("about", "about.cta_title", "Closing heading", "Let us dress your occasion.", "text", 70),

    // ---- collections
    f("collections", "collections.title", "Page heading", "Collections", "text", 60),
    f("collections", "collections.text", "Page introduction", "Every kind of piece, arranged the way you would look for it. Open a collection to see what is available.", "long", 300),
    f("collections", "collections.includes_label", "Heading for what a rental includes", "What a rental includes", "text", 60),
    f("collections", "collections.empty", "Message when a collection has no pieces yet", "New pieces are being added to this collection. Message us to ask what is available.", "long", 220),

    // ---- lookbook
    f("lookbook", "lookbook.hero_image", "Header photo", "", "image"),
    f("lookbook", "lookbook.title", "Page heading", "Lookbook", "text", 60),
    f("lookbook", "lookbook.text", "Page introduction", "The pieces, in the order we would show them to you. Filter by occasion or by kind of jewellery.", "long", 300),

    // ---- gallery
    f("gallery", "gallery.title", "Page heading", "Gallery", "text", 60),
    f("gallery", "gallery.text", "Page introduction", "A closer look at the jewellery.", "long", 300),

    // ---- contact
    f("contact", "contact.title", "Page heading", "Contact", "text", 60),
    f("contact", "contact.text", "Page introduction", "Ask about a piece, check a date, or simply say hello. We reply personally.", "long", 300),
    f("contact", "contact.visit_title", "Visit heading", "Find us", "text", 60),
    f("contact", "contact.form_title", "Form heading", "Send a message", "text", 60),
    f("contact", "contact.form_text", "Form text", "Leave your number and we will call or message you back.", "long", 200),

    // ---- book
    f("book", "book.hero_image", "Side photo", "", "image"),
    f("book", "book.title", "Page heading", "Book jewellery for your event", "text", 90),
    f("book", "book.text", "Page introduction", "Tell us about the occasion and the pieces you like. This is an enquiry, not a payment. We will contact you to confirm availability and the terms.", "long", 400),
    f("book", "book.side_title", "What happens next heading", "What happens next", "text", 60),
    f("book", "book.side_text", "What happens next (one step per line)", "We read your enquiry and check the pieces for your date.\nWe call or message you to confirm what is available.\nYou confirm, and we arrange collection.", "long", 500),
    f("book", "book.success_title", "Message after sending", "Thank you, we have your enquiry.", "text", 80),
    f("book", "book.success_text", "Text after sending", "We will contact you on the number you gave to confirm availability.", "long", 240),

    // ---- footer
    f("footer", "footer.blurb", "Footer text", "Jewellery on rent for weddings, celebrations and events.", "long", 240),
    f("footer", "footer.legal", "Small print", "", "text", 160),

    // ---- seo
    f("seo", "seo.home.title", "Home: title", "JOR | Jewellery on Rent in Barabanki", "text", 70),
    f("seo", "seo.home.description", "Home: description", "Bridal, wedding and party jewellery on rent in Barabanki, Uttar Pradesh. Explore imitation and duplicate jewellery collections and book for your event.", "long", 170),
    f("seo", "seo.about.title", "About: title", "About JOR | Jewellery on Rent, Barabanki", "text", 70),
    f("seo", "seo.about.description", "About: description", "The story behind JOR, a jewellery rental house in Barabanki offering imitation jewellery for weddings and events.", "long", 170),
    f("seo", "seo.collections.title", "Collections: title", "Jewellery Collections on Rent | JOR Barabanki", "text", 70),
    f("seo", "seo.collections.description", "Collections: description", "Browse bridal sets, necklaces, earrings and more, available to rent for weddings and events in Barabanki.", "long", 170),
    f("seo", "seo.lookbook.title", "Lookbook: title", "Lookbook | JOR Jewellery on Rent", "text", 70),
    f("seo", "seo.lookbook.description", "Lookbook: description", "Wedding and party jewellery pieces from JOR, arranged by occasion and kind.", "long", 170),
    f("seo", "seo.gallery.title", "Gallery: title", "Gallery | JOR Jewellery on Rent", "text", 70),
    f("seo", "seo.gallery.description", "Gallery: description", "Photographs of the imitation and duplicate jewellery available to rent from JOR in Barabanki.", "long", 170),
    f("seo", "seo.contact.title", "Contact: title", "Contact JOR | Jewellery on Rent, Barabanki", "text", 70),
    f("seo", "seo.contact.description", "Contact: description", "Contact JOR in Barabanki, Uttar Pradesh to ask about jewellery on rent for your wedding or event.", "long", 170),
    f("seo", "seo.book.title", "Book: title", "Book Jewellery for Your Event | JOR Barabanki", "text", 70),
    f("seo", "seo.book.description", "Book: description", "Send an enquiry to rent wedding, bridal or party jewellery in Barabanki. Tell us your date and the pieces you like.", "long", 170),
  ];

  const api = { groups, fields };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.JOR_SCHEMA = api;
})(typeof window !== "undefined" ? window : globalThis);
