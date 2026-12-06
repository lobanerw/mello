const SUPABASE_URL = "https://mrxxueoqdrqtbslrsbjw.supabase.co";
const SUPABASE_PUBLIC_KEY = "sb_publishable_1ECYtGs_MCGe4IirZqjgEQ_1Zpdg76P";
const EDGE_FUNCTION_URL = `${SUPABASE_URL}/functions/v1/swift-api`;

const { createClient } = supabase;

const db = createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false
  }
});

const state = {
  user: null,
  profile: null,
  chats: [],
  contacts: [],
  messages: [],
  gifts: [],
  currentChat: null,
  currentFilter: "all",
  recipientId: null
};

const $ = id => document.getElementById(id);

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function showModal(html) {
  $("modal-content").innerHTML = html;
  $("modal").classList.remove("hidden");
}

function closeModal() {
  $("modal").classList.add("hidden");
}

document.addEventListener("click", event => {
  if (event.target.matches("[data-close-modal]")) {
    closeModal();
  }
});

async function getAccessToken() {
  const { data, error } = await db.auth.getSession();

  if (error) throw error;

  return data.session?.access_token || null;
}

async function api(action, data = {}) {
  const token = await getAccessToken();

  if (!token) {
    throw new Error("Нет активной сессии. Войди в аккаунт заново.");
  }

  const response = await fetch(EDGE_FUNCTION_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`,
      "apikey": SUPABASE_PUBLIC_KEY
    },
    body: JSON.stringify({ action, ...data })
  });

  let result;

  try {
    result = await response.json();
  } catch {
    throw new Error(`Сервер вернул некорректный ответ (${response.status})`);
  }

  if (!response.ok || result.success === false) {
    throw new Error(result.error || `Ошибка сервера (${response.status})`);
  }

  return result;
}

async function initialize() {
  try {
    const { data, error } = await db.auth.getSession();

    if (error) throw error;

    const session = data.session;

    if (!session) {
      state.user = null;
      state.profile = null;

      $("login-screen").classList.remove("hidden");
      $("main-screen").classList.add("hidden");

      return;
    }

    const result = await api("profile_get");

    if (!result.profile) {
      throw new Error("Сервер не вернул профиль пользователя");
    }

    state.profile = result.profile;
    state.user = result.profile.id || session.user.id;

    $("login-screen").classList.add("hidden");
    $("main-screen").classList.remove("hidden");

    updateProfileUI();
    await loadAll();

  } catch (error) {
    console.error(error);

    notify("Не удалось загрузить аккаунт: " + error.message);

    $("login-screen").classList.remove("hidden");
    $("main-screen").classList.add("hidden");
  }
}

function notify(message) {
  alert(message);
}

async function loadAll() {
  await Promise.allSettled([
    loadChats(),
    loadContacts(),
    loadGifts(),
    loadReceivedGifts()
  ]);

  $("coin-balance").textContent = "999 🪙";
}

function updateProfileUI() {
  const profile = state.profile;

  if (!profile) return;

  $("profile-display-name").value = profile.display_name || "";
  $("profile-username").value = profile.username || "";
  $("profile-bio").value = profile.bio || "";

  const letter = (profile.display_name || profile.username || "М")[0];

  $("profile-avatar").textContent = letter;
  $("nav-avatar").textContent = letter;

  if (profile.avatar_url) {
    $("profile-avatar").innerHTML =
      `<img src="${escapeHtml(profile.avatar_url)}" alt="">`;

    $("nav-avatar").innerHTML =
      `<img src="${escapeHtml(profile.avatar_url)}" alt="">`;
  }
}

// Навигация

function openPage(pageId) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  $(pageId).classList.add("active");

  document.querySelectorAll(".nav-button").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === pageId
    );
  });

  $("main-screen").classList.remove("hidden");
}

document.querySelectorAll(".nav-button").forEach(button => {
  button.addEventListener("click", () => {
    openPage(button.dataset.page);
  });
});

// Чаты

async function loadChats() {
  const { data: memberships, error } = await db
    .from("mello_chat_members")
    .select("chat_id")
    .eq("user_id", state.user);

  if (error) throw error;

  const ids = [...new Set(
    (memberships || []).map(item => item.chat_id)
  )];

  if (!ids.length) {
    state.chats = [];
    renderChats();
    return;
  }

  const { data, error: chatsError } = await db
    .from("mello_chats")
    .select("*")
    .in("id", ids)
    .order("created_at", { ascending: false });

  if (chatsError) throw chatsError;

  state.chats = data || [];

  renderChats();
}

function getChatTitle(chat) {
  return chat.title || chat.name || (
    chat.type === "channel" ? "Канал" :
    chat.type === "group" ? "Группа" : "Личный чат"
  );
}

function renderChats() {
  const search = $("chat-search").value.toLowerCase();

  const filtered = state.chats.filter(chat => {
    const type = chat.type || "personal";

    const matchesFilter =
      state.currentFilter === "all" ||
      type === state.currentFilter;

    return matchesFilter &&
      getChatTitle(chat).toLowerCase().includes(search);
  });

  if (!filtered.length) {
    $("chat-list").innerHTML =
      `<div class="empty-state">Пока нет чатов</div>`;

    return;
  }

  $("chat-list").innerHTML = filtered.map(chat => `
    <div class="list-item" data-chat-id="${escapeHtml(chat.id)}">
      <div class="avatar">
        ${escapeHtml(getChatTitle(chat)[0] || "М")}
      </div>

      <div class="item-main">
        <strong>${escapeHtml(getChatTitle(chat))}</strong>
        <p>${escapeHtml(chat.type || "personal")}</p>
      </div>
    </div>
  `).join("");

  document.querySelectorAll("[data-chat-id]").forEach(item => {
    item.addEventListener("click", () => {
      openChat(item.dataset.chatId);
    });
  });
}

$("chat-search").addEventListener("input", renderChats);

document.querySelectorAll(".filter").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".filter").forEach(item => {
      item.classList.remove("active");
    });

    button.classList.add("active");

    state.currentFilter = button.dataset.filter;

    renderChats();
  });
});

async function openChat(chatId) {
  const chat = state.chats.find(item => item.id === chatId);

  if (!chat) return;

  state.currentChat = chat;

  $("open-chat-title").textContent = getChatTitle(chat);
  $("open-chat-subtitle").textContent = "";

  $("chats-page").classList.remove("active");
  $("chat-page").classList.add("active");

  await loadMessages();
}

$("back-to-chats").addEventListener("click", () => {
  $("chat-page").classList.remove("active");
  $("chats-page").classList.add("active");
});

async function loadMessages() {
  if (!state.currentChat) return;

  const { data, error } = await db
    .from("mello_messages")
    .select("*")
    .eq("chat_id", state.currentChat.id)
    .order("created_at", { ascending: true });

  if (error) {
    notify("Не удалось загрузить сообщения: " + error.message);
    return;
  }

  state.messages = data || [];

  renderMessages();
}

function renderMessages() {
  const list = $("message-list");

  if (!state.messages.length) {
    list.innerHTML =
      `<div class="empty-state">Начните переписку!</div>`;

    return;
  }

  list.innerHTML = state.messages.map(message => {
    const mine = message.sender_id === state.user;
    const isGift = message.message_type === "gift";

    if (isGift) {
      const gift = state.gifts.find(
        item => item.id === message.gift_id
      );

      return `
        <div class="message gift-message ${mine ? "mine" : ""}">
          🎁 <strong>${escapeHtml(gift?.name || "Подарок")}</strong>
          <small>
            ${mine ? "Вы отправили подарок" : "Вам отправили подарок"}
          </small>
        </div>
      `;
    }

    return `
      <div class="message ${mine ? "mine" : ""}">
        ${escapeHtml(message.content || "")}
        <small>${mine ? "Вы" : "Собеседник"}</small>
      </div>
    `;
  }).join("");

  list.scrollTop = list.scrollHeight;
}

async function sendMessage() {
  const content = $("message-input").value.trim();

  if (!content || !state.currentChat) return;

  const { error } = await db
    .from("mello_messages")
    .insert({
      chat_id: state.currentChat.id,
      sender_id: state.user,
      content,
      message_type: "text"
    });

  if (error) {
    notify("Не удалось отправить сообщение: " + error.message);
    return;
  }

  $("message-input").value = "";

  await loadMessages();
}

$("send-message-button").addEventListener("click", sendMessage);

$("message-input").addEventListener("keydown", event => {
  if (event.key === "Enter") sendMessage();
});

// Создание чата

$("new-chat-button").addEventListener("click", () => {
  showModal(`
    <h2>Создать</h2>

    <input id="new-chat-title" placeholder="Название">

    <select id="new-chat-type">
      <option value="personal">Личный чат</option>
      <option value="group">Группа</option>
      <option value="channel">Канал</option>
    </select>

    <input
      id="new-chat-recipient"
      placeholder="Логин участника"
    >

    <button id="create-chat-confirm" class="primary-button">
      Создать
    </button>
  `);

  $("create-chat-confirm").addEventListener("click", createChat);
});

async function createChat() {
  const title = $("new-chat-title").value.trim();
  const type = $("new-chat-type").value;
  const username = $("new-chat-recipient").value.trim();

  if (!username) {
    notify("Укажи логин участника");
    return;
  }

  const { data: recipient, error: profileError } = await db
    .from("mello_profiles")
    .select("id, username")
    .eq("username", username.toLowerCase())
    .maybeSingle();

  if (profileError) {
    notify(profileError.message);
    return;
  }

  if (!recipient) {
    notify("Пользователь не найден");
    return;
  }

  if (recipient.id === state.user) {
    notify("Нельзя создать чат с самим собой");
    return;
  }

  const { data: chat, error } = await db
    .from("mello_chats")
    .insert({
      title: title || null,
      type,
      created_by: state.user
    })
    .select("*")
    .single();

  if (error) {
    notify("Ошибка создания чата: " + error.message);
    return;
  }

  const { error: memberError } = await db
    .from("mello_chat_members")
    .insert([
      {
        chat_id: chat.id,
        user_id: state.user,
        role: "owner"
      },
      {
        chat_id: chat.id,
        user_id: recipient.id,
        role: "member"
      }
    ]);

  if (memberError) {
    notify(
      "Чат создан, но не удалось добавить участников: " +
      memberError.message
    );

    return;
  }

  closeModal();

  await loadChats();

  openChat(chat.id);
}

// Контакты

async function loadContacts() {
  const { data, error } = await db
    .from("mello_contacts")
    .select("*")
    .eq("user_id", state.user);

  if (error) throw error;

  state.contacts = data || [];

  renderContacts();
}

async function renderContacts() {
  if (!state.contacts.length) {
    $("contact-list").innerHTML =
      `<div class="empty-state">Контактов пока нет</div>`;

    return;
  }

  const ids = state.contacts.map(
    contact => contact.contact_id
  );

  const { data } = await db
    .from("mello_profiles")
    .select("id, username, display_name, avatar_url")
    .in("id", ids);

  const profiles = data || [];

  $("contact-list").innerHTML = profiles.map(profile => `
    <div class="list-item">
      <div class="avatar">
        ${escapeHtml((profile.display_name || profile.username)[0])}
      </div>

      <div class="item-main">
        <strong>
          ${escapeHtml(profile.display_name || profile.username)}
        </strong>

        <p>@${escapeHtml(profile.username)}</p>
      </div>

      <button
        class="secondary-button"
        data-remove-contact="${profile.id}"
      >
        Удалить
      </button>
    </div>
  `).join("");

  document.querySelectorAll("[data-remove-contact]").forEach(button => {
    button.addEventListener("click", () => {
      removeContact(button.dataset.removeContact);
    });
  });
}

$("add-contact-button").addEventListener("click", addContact);

async function addContact() {
  const username = $("contact-username")
    .value.trim().toLowerCase();

  if (!username) return;

  const { data: profile, error } = await db
    .from("mello_profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();

  if (error) {
    notify(error.message);
    return;
  }

  if (!profile) {
    notify("Пользователь не найден");
    return;
  }

  if (profile.id === state.user) {
    notify("Нельзя добавить себя");
    return;
  }

  const { error: insertError } = await db
    .from("mello_contacts")
    .insert({
      user_id: state.user,
      contact_id: profile.id
    });

  if (insertError) {
    notify("Не удалось добавить контакт: " + insertError.message);
    return;
  }

  $("contact-username").value = "";

  await loadContacts();
}

async function removeContact(contactId) {
  if (!confirm("Удалить контакт?")) return;

  const { error } = await db
    .from("mello_contacts")
    .delete()
    .eq("user_id", state.user)
    .eq("contact_id", contactId);

  if (error) {
    notify(error.message);
    return;
  }

  await loadContacts();
}

// Подарки

const giftSvg = {
  box: `<svg viewBox="0 0 100 100" fill="none"><rect x="17" y="39" width="66" height="48" rx="7" fill="#E9A44B"/><path d="M50 39V87M17 53H83" stroke="#FFF1C7" stroke-width="8"/><path d="M50 39C22 39 22 13 38 15C49 16 50 39 50 39ZM50 39C78 39 78 13 62 15C51 16 50 39 50 39Z" fill="#E96F86" stroke="#C84F69" stroke-width="3"/></svg>`,

  rose: `<svg viewBox="0 0 100 100" fill="none"><path d="M51 43C45 60 49 76 37 88M51 56C65 53 71 62 78 59" stroke="#4C9C65" stroke-width="6" stroke-linecap="round"/><path d="M51 47C28 42 27 20 43 17C48 7 68 13 65 29C81 39 66 55 51 47Z" fill="#E85D79"/><path d="M50 45C42 37 44 26 54 23C63 28 62 38 50 45Z" fill="#B92F5B"/></svg>`,

  star: `<svg viewBox="0 0 100 100"><path d="M50 7L61 36L92 38L68 58L76 89L50 72L24 89L32 58L8 38L39 36Z" fill="#FFD34E" stroke="#E4A92C" stroke-width="4"/></svg>`,

  trophy: `<svg viewBox="0 0 100 100" fill="none"><path d="M31 17H69V40C69 56 60 65 50 65C40 65 31 56 31 40V17Z" fill="#F6C84B" stroke="#D69D26" stroke-width="4"/><path d="M31 26H16V36C16 49 25 52 38 52M69 26H84V36C84 49 75 52 62 52" stroke="#D69D26" stroke-width="6"/><path d="M50 65V82M34 88H66M39 82H61" stroke="#D69D26" stroke-width="6"/></svg>`,

  cat: `<svg viewBox="0 0 100 100"><path d="M20 39L22 12L43 28H57L78 12L80 39C91 67 72 88 50 88C28 88 9 67 20 39Z" fill="#E8A6C6" stroke="#B96F9C" stroke-width="4"/><circle cx="37" cy="51" r="4" fill="#443044"/><circle cx="63" cy="51" r="4" fill="#443044"/><path d="M45 65Q50 71 55 65M50 61V66" stroke="#443044" stroke-width="3" stroke-linecap="round"/></svg>`,

  crystal: `<svg viewBox="0 0 100 100"><path d="M50 7L78 29L70 75L50 93L30 75L22 29Z" fill="#8CDCF2" stroke="#4AADD0" stroke-width="4"/><path d="M22 29H78M50 7L42 29L50 93L59 29Z" fill="#D5F7FF" opacity=".7"/><path d="M22 29L50 7L78 29" stroke="#E8FCFF" stroke-width="4"/></svg>`
};

async function loadGifts() {
  const result = await api("gifts_catalog");

  state.gifts = result.gifts || [];

  $("coin-balance").textContent = `${result.coins ?? 999} 🪙`;
}

function giftCard(gift, mode = "catalog") {
  const svg = giftSvg[gift.icon_key] || giftSvg.box;

  return `
    <div class="gift-card">
      <div class="gift-icon">${svg}</div>

      <strong>${escapeHtml(gift.name)}</strong>

      <small>${gift.price_coins} 🪙</small>

      ${mode === "catalog"
        ? `<button data-send-gift="${escapeHtml(gift.id)}">Выбрать</button>`
        : `<small>${gift.is_hidden ? "Скрыт" : "В профиле"}</small>`}
    </div>
  `;
}

$("open-gifts-button").addEventListener("click", openGiftCatalog);
$("settings-gifts-button").addEventListener("click", openGiftCatalog);

async function openGiftCatalog() {
  try {
    await loadGifts();

    showModal(`
      <h2>Каталог подарков 🎁</h2>

      <p>Твой баланс: <strong>999 🪙</strong></p>

      <div class="gift-grid">
        ${state.gifts.map(gift => giftCard(gift)).join("")}
      </div>
    `);

    document.querySelectorAll("[data-send-gift]").forEach(button => {
      button.addEventListener("click", () => {
        chooseGift(button.dataset.sendGift);
      });
    });

  } catch (error) {
    notify("Не удалось загрузить подарки: " + error.message);
  }
}

async function chooseGift(giftId) {
  if (!state.currentChat) {
    notify("Сначала открой чат");
    return;
  }

  const { data: members, error } = await db
    .from("mello_chat_members")
    .select("user_id")
    .eq("chat_id", state.currentChat.id);

  if (error) {
    notify(error.message);
    return;
  }

  const otherIds = (members || [])
    .map(member => member.user_id)
    .filter(id => id !== state.user);

  if (!otherIds.length) {
    notify("В чате нет другого участника");
    return;
  }

  const { data: profiles, error: profilesError } = await db
    .from("mello_profiles")
    .select("id, username, display_name")
    .in("id", otherIds);

  if (profilesError) {
    notify(profilesError.message);
    return;
  }

  closeModal();

  showModal(`
    <h2>Кому отправить подарок?</h2>

    <div class="item-list">
      ${(profiles || []).map(profile => `
        <button
          class="list-item"
          data-gift-recipient="${profile.id}"
        >
          <div class="avatar">
            ${escapeHtml((profile.display_name || profile.username)[0])}
          </div>

          <div class="item-main">
            <strong>
              ${escapeHtml(profile.display_name || profile.username)}
            </strong>

            <p>@${escapeHtml(profile.username)}</p>
          </div>
        </button>
      `).join("")}
    </div>
  `);

  document.querySelectorAll("[data-gift-recipient]").forEach(button => {
    button.addEventListener("click", () => {
      sendGift(giftId, button.dataset.giftRecipient);
    });
  });
}

async function sendGift(giftId, recipientId) {
  if (!state.currentChat) return;

  try {
    const result = await api("gift_send", {
      gift_id: giftId,
      chat_id: state.currentChat.id,
      recipient_id: recipientId
    });

    closeModal();

    $("coin-balance").textContent =
      `${result.coins ?? 999} 🪙`;

    await loadMessages();

    notify("Подарок отправлен! 🎁");

  } catch (error) {
    notify("Не удалось отправить подарок: " + error.message);
  }
}

async function loadReceivedGifts() {
  const result = await api("gifts_received");

  renderReceivedGifts(result.gifts || []);
}

function renderReceivedGifts(gifts) {
  const visible = gifts.filter(item => !item.is_hidden);

  if (!visible.length) {
    $("profile-gifts").innerHTML =
      `<div class="empty-state">Подарков пока нет</div>`;

    return;
  }

  $("profile-gifts").innerHTML = visible.map(item => {
    const gift = item.gift || {};
    const svg = giftSvg[gift.icon_key] || giftSvg.box;

    return `
      <div class="gift-card">
        <div class="gift-icon">${svg}</div>

        <strong>${escapeHtml(gift.name || "Подарок")}</strong>

        <small>Получен в Мелло</small>

        <button data-hide-gift="${item.id}">
          Скрыть
        </button>
      </div>
    `;
  }).join("");

  document.querySelectorAll("[data-hide-gift]").forEach(button => {
    button.addEventListener("click", () => {
      hideGift(button.dataset.hideGift);
    });
  });
}

async function hideGift(giftRecordId) {
  try {
    await api("gift_hide", {
      gift_record_id: giftRecordId
    });

    await loadReceivedGifts();

  } catch (error) {
    notify(error.message);
  }
}

// Профиль

$("save-profile-button").addEventListener("click", saveProfile);

async function saveProfile() {
  const profile = {
    ...state.profile,
    display_name: $("profile-display-name").value.trim(),
    username: $("profile-username").value.trim(),
    bio: $("profile-bio").value.trim()
  };

  try {
    const result = await api("profile_update", {
      display_name: profile.display_name,
      username: profile.username,
      bio: profile.bio
    });

    state.profile = result.profile;

    updateProfileUI();

    notify("Профиль сохранён");

  } catch (error) {
    notify("Не удалось сохранить профиль: " + error.message);
  }
}

$("avatar-input").addEventListener("change", event => {
  const file = event.target.files[0];

  if (!file) return;

  if (file.size > 2 * 1024 * 1024) {
    notify("Максимальный размер аватара: 2 МБ");
    return;
  }

  const reader = new FileReader();

  reader.onload = () => {
    const image = reader.result;

    $("profile-avatar").innerHTML =
      `<img src="${image}" alt="">`;

    $("nav-avatar").innerHTML =
      `<img src="${image}" alt="">`;

    notify(
      "Аватар показан в этом браузере. Для синхронизации между устройствами нужно подключить Supabase Storage."
    );
  };

  reader.readAsDataURL(file);
});

// Выход

$("logout-button").addEventListener("click", logout);

async function logout() {
  try {
    const { error } = await db.auth.signOut();

    if (error) throw error;

  } catch (error) {
    notify("Не удалось выйти: " + error.message);
    return;
  }

  localStorage.removeItem("mello_access_token");
  localStorage.removeItem("mello_refresh_token");

  location.reload();
}

// Авторизация без SMS и без Anonymous Sign-Ins.
//
// Телефон превращается во внутренний технический email.
// Код доступа становится паролем Supabase.

function phoneToInternalEmail(phone) {
  const digits = phone.replace(/\D/g, "");

  if (digits.length < 5) {
    throw new Error("Введи номер телефона с кодом страны");
  }

  return `m${digits}@accounts.mello.invalid`;
}

function codeToPassword(code) {
  return `Mello-Access-${code}`;
}

const loginButton = $("demo-login-button");

if (loginButton) {
  loginButton.addEventListener("click", async () => {
    const phone = $("login-phone").value.trim();
    const code = $("login-code").value.trim();

    if (!phone || !code) {
      notify("Введи номер телефона и код доступа");
      return;
    }

    let email;

    try {
      email = phoneToInternalEmail(phone);
    } catch (error) {
      notify(error.message);
      return;
    }

    loginButton.disabled = true;
    loginButton.textContent = "Входим...";

    try {
      const password = codeToPassword(code);

      // Сначала пробуем войти в существующий аккаунт.
      let { data, error } = await db.auth.signInWithPassword({
        email,
        password
      });

      // Если аккаунта ещё нет, создаём его.
      if (
        error &&
        /invalid login credentials|invalid credentials/i.test(error.message)
      ) {
        const signup = await db.auth.signUp({
          email,
          password,
          options: {
            data: {
              mello_phone_login: true,
              phone_label: phone
            }
          }
        });

        if (signup.error) {
          if (
            /already registered|already been registered/i.test(
              signup.error.message
            )
          ) {
            throw new Error(
              "Неверный код доступа для этого номера"
            );
          }

          throw signup.error;
        }

        data = signup.data;

        if (!data.session) {
          throw new Error(
            "Supabase не создал сессию. Отключи Confirm email в настройках Email-провайдера Supabase."
          );
        }

      } else if (error) {
        throw error;
      }

      if (!data?.session) {
        throw new Error(
          "Сессия не создана. Проверь настройки Email-провайдера Supabase."
        );
      }

      await initialize();

    } catch (error) {
      console.error(error);

      notify("Ошибка входа: " + error.message);

    } finally {
      loginButton.disabled = false;
      loginButton.textContent = "Войти в Мелло";
    }
  });
}

initialize();
