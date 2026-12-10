/* Evergreen AI Link — homepage chat widget.
   Answers common questions from the site, collects lead details,
   and saves them to the Supabase chat_leads table.
   No live Muse connection: answers are written by Kate's team
   (the same wording as the site), and Kate follows up in person. */
(function () {
  var config = window.EVERGREEN_CONFIG || {};
  var PRICING_URL = "ai-ready-business-setup.html#pricing";
  var BOOKING_URL = config.bookingUrl || PRICING_URL;

  var state = {
    open: false,
    greeted: false,
    leadStep: null, // null | name | business | contact | need
    lead: { name: "", business_name: "", email: "", phone: "", need: "" },
    transcript: []
  };

  // Security: visitors may type up to 1,000 characters — letters, numbers,
  // punctuation, spaces, accents, emoji, and symbols are all allowed.
  // BLOCKED (stripped before anything is shown or saved), because they let
  // someone inject code into the page or the database:
  //   < and >  — angle brackets, so no one can open an HTML tag
  //   <script, javascript:, data:text/html, on...= (onclick, onerror, …)
  //   — these only work with < > or quotes forming a tag, so stripping
  //   < > already breaks them; they are also matched and removed here
  //   control characters (\x00–\x1F except tab/newline) and null bytes
  // User messages are also rendered with textContent (never innerHTML),
  // and leads are sent to Supabase as JSON, so typed text can never
  // run as code on the site.
  var MAX_CHARS = 1000;
  function sanitizeText(text) {
    return (text || "")
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
      .replace(/<\s*script/gi, "")
      .replace(/javascript\s*:/gi, "")
      .replace(/data\s*:\s*text\/html/gi, "")
      .replace(/on\w+\s*=/gi, "")
      .replace(/[<>]/g, "")
      .slice(0, MAX_CHARS);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function addMsg(text, who, isHtml) {
    var wrap = document.querySelector(".eg-chat-messages");
    if (!wrap) return;
    var msg = el("div", "eg-chat-msg eg-" + who);
    if (isHtml) msg.innerHTML = text; else msg.textContent = text;
    wrap.appendChild(msg);
    wrap.scrollTop = wrap.scrollHeight;
    state.transcript.push({ who: who, text: text });
  }

  function addChips(labels) {
    var wrap = document.querySelector(".eg-chat-messages");
    if (!wrap) return;
    var row = el("div", "eg-chat-chips");
    labels.forEach(function (label) {
      var b = el("button", "eg-chat-chip", label);
      b.type = "button";
      b.addEventListener("click", function () {
        row.remove();
        handleUser(label);
      });
      row.appendChild(b);
    });
    wrap.appendChild(row);
    wrap.scrollTop = wrap.scrollHeight;
  }

  function link(text, href) {
    return '<a href="' + href + '" target="_blank" rel="noopener">' + text + "</a>";
  }

  function answerFor(text) {
    var t = (" " + text.toLowerCase() + " ");
    if (/(price|pricing|cost|how much|550|1100|1500|\$)/.test(t)) {
      return {
        html: "Here are the plans:<br><br><strong>Starter — $550:</strong> website, Google listing, contact + booking, business email, basic SEO.<br><strong>Growth — $1,100:</strong> everything in Starter, plus more pages and stronger lead capture.<br><strong>Optional AI tool — $1,500 per tool:</strong> website chat, email follow-up, appointment help, lead qualifier, FAQ helper, or workflow automation.<br><br>See them all here: " + link("Pricing &amp; setup options", PRICING_URL),
        chips: ["Book a free call", "Starter vs Growth?", "Talk to Kate"]
      };
    }
    if (/(starter vs growth|difference|which plan|which one)/.test(t)) {
      return {
        html: "Starter ($550) is the clean foundation — website, Google, booking, email, SEO. Growth ($1,100) is everything in Starter, plus more pages, stronger service presentation, and better lead capture. Not sure? A free call is the fastest way to pick — Kate will tell you honestly if Starter is enough.",
        chips: ["Book a free call", "See pricing", "Talk to Kate"]
      };
    }
    if (/(book|call|schedule|appointment|meet|free call|consult)/.test(t)) {
      return {
        html: "You can book a free 45-minute call, Wednesdays or Thursdays, 3–7 PM ET, on Google Meet. " + link("Book Call", PRICING_URL) + " — just pick a time and tell us which setup you're thinking about (Starter, Growth, or an AI tool).",
        chips: ["See pricing", "What do you do?", "Talk to Kate"]
      };
    }
    if (/(what do you do|services|website|google|follow up|help with|offer)/.test(t)) {
      return {
        html: "Three simple things, done for you:<br><br><strong>1. Get found</strong> — a clear website and a complete Google listing.<br><strong>2. Get leads</strong> — easy ways to contact you and book with you.<br><strong>3. Follow up</strong> — friendly, automatic reminders and replies, so no lead goes cold.<br><br>Want the full list? " + link("See all services", "services.html"),
        chips: ["See pricing", "Book a free call", "Talk to Kate"]
      };
    }
    if (/(hours|when|open|time|available)/.test(t)) {
      return {
        html: "Free calls are Wednesdays and Thursdays, 3–7 PM ET, on Google Meet. For anything else, leave your details here and Kate will get back to you.",
        chips: ["Book a free call", "Talk to Kate"]
      };
    }
    if (/(where|location|area|tampa|riverview|florida)/.test(t)) {
      return {
        html: "We're based in the Tampa Bay area (Riverview, FL) and work with small, local businesses — mostly in Hillsborough County and nearby. Calls are on Google Meet, so the setup work can happen wherever you are.",
        chips: ["Book a free call", "See pricing"]
      };
    }
    if (/(human|talk to kate|kate|person|email|phone|contact)/.test(t)) {
      startLead();
      return null;
    }
    if (/(thank|thanks)/.test(t)) {
      return { html: "You're welcome! Anything else — pricing, booking a call, or what we do?", chips: ["See pricing", "Book a free call", "What do you do?"] };
    }
    if (/(hi|hello|hey|good morning|good afternoon)/.test(t)) {
      return { html: "Hi! I can help with pricing, booking a free call, or what Evergreen AI Link does. What would you like to know?", chips: ["See pricing", "Book a free call", "What do you do?"] };
    }
    return {
      html: "I can help with pricing, booking a free 45-minute call, or what we do — or I can take your details and Kate will follow up with you personally. What works best?",
      chips: ["See pricing", "Book a free call", "Talk to Kate"]
    };
  }

  function startLead() {
    if (state.leadStep) return;
    state.leadStep = "name";
    addMsg("Happy to — I'll pass your details to Kate and she'll follow up personally. What's your name?", "bot");
  }

  function handleLeadStep(text) {
    var step = state.leadStep;
    if (step === "name") {
      state.lead.name = text;
      state.leadStep = "business";
      addMsg("Thanks, " + text.split(" ")[0] + "! What's your business name? (You can type 'skip' if you'd rather not say yet.)", "bot");
    } else if (step === "business") {
      if (text.toLowerCase() !== "skip") state.lead.business_name = text;
      state.leadStep = "contact";
      addMsg("And what's the best way for Kate to reach you — your email or phone number?", "bot");
    } else if (step === "contact") {
      if (/@/.test(text)) state.lead.email = text;
      else state.lead.phone = text;
      state.leadStep = "need";
      addMsg("Last one — what do you need help with? For example: a website, Google listing, follow-up, or an AI tool.", "bot");
    } else if (step === "need") {
      state.lead.need = text;
      state.leadStep = "saving";
      addMsg("Got it — saving your details now…", "bot");
      saveLead();
    }
  }

  function saveLead() {
    var sb = config.supabase || {};
    var payload = {
      name: sanitizeText(state.lead.name),
      business_name: sanitizeText(state.lead.business_name) || null,
      email: sanitizeText(state.lead.email) || null,
      phone: sanitizeText(state.lead.phone) || null,
      need: sanitizeText(state.lead.need),
      transcript: state.transcript,
      source: "homepage chat"
    };
    if (!sb.url || !sb.anonKey) {
      addMsg("I couldn't save that just now — please email Kate at evergreenailink@gmail.com, or " + link("book a free call", PRICING_URL) + ".", "bot", true);
      state.leadStep = null;
      return;
    }
    fetch(sb.url + "/rest/v1/chat_leads", {
      method: "POST",
      headers: {
        "apikey": sb.anonKey,
        "Authorization": "Bearer " + sb.anonKey,
        "Content-Type": "application/json",
        "Prefer": "return=minimal"
      },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) throw new Error("save failed: " + res.status);
      addMsg("Thanks, " + (state.lead.name || "there") + " — your details are saved and Kate will follow up. If you'd like, you can also " + link("book a free 45-minute call", PRICING_URL) + " right now (Wed/Thu, 3–7 PM ET).", "bot", true);
    }).catch(function () {
      addMsg("Something blocked saving that — please email Kate at evergreenailink@gmail.com, or " + link("book a free call", PRICING_URL) + ".", "bot", true);
    }).finally(function () {
      state.leadStep = null;
    });
  }

  function handleUser(text) {
    text = sanitizeText(text);
    if (!text.trim()) return;
    addMsg(text, "user");
    if (state.leadStep && state.leadStep !== "saving") {
      handleLeadStep(text);
      return;
    }
    var ans = answerFor(text);
    if (!ans) return;
    addMsg(ans.html, "bot", true);
    if (ans.chips) addChips(ans.chips);
  }

  function toggle(open) {
    state.open = open == null ? !state.open : open;
    var panel = document.querySelector(".eg-chat-panel");
    var btn = document.querySelector(".eg-chat-button");
    if (panel) panel.classList.toggle("eg-open", state.open);
    if (btn) btn.setAttribute("aria-expanded", state.open ? "true" : "false");
    if (state.open && !state.greeted) {
      state.greeted = true;
      addMsg("Hi, I'm the Evergreen AI Link assistant. I can answer questions about pricing, booking a free call, and what we do — or take your details so Kate can follow up.", "bot");
      addChips(["See pricing", "Book a free call", "What do you do?", "Talk to Kate"]);
    }
    if (state.open) {
      var input = document.querySelector(".eg-chat-input");
      if (input) input.focus();
    }
  }

  function build() {
    if (document.querySelector(".eg-chat-widget")) return;
    var widget = el("div", "eg-chat-widget");

    var panel = el("div", "eg-chat-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Chat with Evergreen AI Link");
    var head = el("div", "eg-chat-head");
    head.appendChild(el("div", "eg-chat-title", "Evergreen AI Link"));
    head.appendChild(el("div", "eg-chat-sub", "Ask a question, or leave your details for Kate."));
    var close = el("button", "eg-chat-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close chat");
    close.addEventListener("click", function () { toggle(false); });
    head.appendChild(close);
    panel.appendChild(head);
    panel.appendChild(el("div", "eg-chat-messages"));
    var form = el("form", "eg-chat-form");
    var input = el("input", "eg-chat-input");
    input.type = "text";
    input.placeholder = "Type your question…";
    input.setAttribute("aria-label", "Type your question");
    input.setAttribute("maxlength", "1000");
    var counter = el("div", "eg-chat-counter", "0 / 1000");
    input.addEventListener("input", function () {
      counter.textContent = input.value.length + " / 1000";
    });
    var send = el("button", "eg-chat-send", "Send");
    send.type = "submit";
    form.appendChild(input);
    form.appendChild(counter);
    form.appendChild(send);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = input.value.trim();
      if (!v) return;
      input.value = "";
      counter.textContent = "0 / 1000";
      handleUser(v);
    });
    panel.appendChild(form);
    widget.appendChild(panel);

    var btn = el("button", "eg-chat-button", null);
    btn.type = "button";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", "Open chat with Evergreen AI Link");
    btn.innerHTML = '<span class="eg-chat-hello">Hi! Questions? Chat with us</span>' +
      '<svg class="eg-mascot" viewBox="0 0 64 64" aria-hidden="true">' +
      '<circle cx="32" cy="32" r="30" fill="#0b3d2e"/>' +
      '<path d="M13 64 Q13 44 32 42 Q51 44 51 64 Z" fill="#a5d6a7"/>' +
      '<path d="M18 50 L12 60" stroke="#a5d6a7" stroke-width="6" stroke-linecap="round"/>' +
      '<g class="eg-wave-arm"><path d="M46 48 L57 32" stroke="#a5d6a7" stroke-width="6" stroke-linecap="round"/>' +
      '<circle cx="58" cy="29" r="5" fill="#ffe0b2"/></g>' +
      '<circle cx="32" cy="22" r="10" fill="#ffe0b2"/>' +
      '<path d="M22 21 Q21 11 32 11 Q43 11 42 21 Q39 15 32 15 Q25 15 22 21 Z" fill="#0b3d2e"/>' +
      '<circle cx="28.5" cy="22" r="1.6" fill="#0b3d2e"/><circle cx="35.5" cy="22" r="1.6" fill="#0b3d2e"/>' +
      '<path d="M29 27 Q32 30 35 27" stroke="#0b3d2e" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
      '</svg>';
    btn.addEventListener("click", function () { toggle(); });
    widget.appendChild(btn);

    document.body.appendChild(widget);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", build);
  } else {
    build();
  }
})();
