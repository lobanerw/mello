
const $ = id => document.getElementById(id);

const STORAGE = {
  user: "mello_user",
  chats: "mello_chats",
  contacts: "mello_contacts"
};

let user = JSON.parse(localStorage.getItem(STORAGE.user) || "null");
let chats = JSON.parse(localStorage.getItem(STORAGE.chats) || "[]");
let contacts = JSON.parse(localStorage.getItem(STORAGE.contacts) || "[]");
let currentChat = null;
let currentFilter = "all";

function save() {
  localStorage.setItem(STORAGE.user, JSON.stringify(user));
  localStorage.setItem(STORAGE.chats, JSON.stringify(chats));
  localStorage.setItem(STORAGE.contacts, JSON.stringify(contacts));
}

function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 2500);
}

function showApp() {
  $("authScreen").hidden = true;
  $("app").hidden = false;

  $("settingsPhone").textContent = user.phone;
  $("profileName").value = user.name || "";
  $("profileUsername").value = user.username || "";
  $("profileBio").value = user.bio || "";

  updateAvatar();
  renderChats();
  renderContacts();
}

function showAuth() {
  $("authScreen").hidden = false;
  $("app").hidden = true;
  $("phoneStep").hidden = false;
  $("codeStep").hidden = true;
}

$("sendCode").addEventListener("click", () => {
  const phone = $("phone").value.trim();

  if (!phone) {
    toast("Введите номер телефона");
    return;
  }

  sessionStorage.setItem("mello_pending_phone", phone);

  $("phoneStep").hidden = true;
  $("codeStep").hidden = false;
  $("authTitle").textContent = "Почти готово!";
  $("authDescription").textContent = "Введите любой код для входа";
});

$("backButton").addEventListener("click", () => {
  $("phoneStep").hidden = false;
  $("codeStep").hidden = true;
});

$("loginButton").addEventListener("click", () => {
  const code = $("code").value.trim();
  const phone = sessionStorage.getItem("mello_pending_phone");

  if (!code) {
    toast("Введите любой код");
    return;
  }

  if (!user || user.phone !== phone) {
    user = {
      phone,
      name: "",
      username: "",
      bio: "",
      avatar: ""
    };
  }

  save();
  sessionStorage.removeItem("mello_pending_phone");
  showApp();
});

function switchPage(pageId) {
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
}

document.querySelectorAll(".nav-button").forEach(button => {
  button.addEventListener("click", () => {
    switchPage(button.dataset.page);
  });
});

$("logoutButton").addEventListener("click", () => {
  if (!confirm("Выйти из аккаунта?")) return;

  user = null;
  localStorage.removeItem(STORAGE.user);
  showAuth();
});

function updateAvatar() {
  const placeholder = createPlaceholder();

  $("profileAvatar").src = user.avatar || placeholder;
  $("navAvatar").src = user.avatar || placeholder;
}

function createPlaceholder() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120">
    <rect width="100%" height="100%" fill="#eee8fa"/>
    <text x="50%" y="55%" text-anchor="middle" font-size="55"
      fill="#7655c9">?</text>
  </svg>`;

  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

$("avatarInput").addEventListener("change", event => {
  const file = event.target.files[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    toast("Выберите изображение");
    return;
  }

  if (file.size > 2 * 1024 * 1024) {
    toast("Изображение должно быть меньше 2 МБ");
    return;
  }

  const reader = new FileReader();

  reader.onload = () => {
    user.avatar = reader.result;
    save();
    updateAvatar();
    toast("Аватар обновлён");
  };

  reader.readAsDataURL(file);
});

$("saveProfile").addEventListener("click", () => {
  user.name = $("profileName").value.trim();
  user.username = $("profileUsername").value.trim()
    .replace(/^@/, "");
  user.bio = $("profileBio").value.trim();

  save();
  toast("Профиль сохранён");
});

function renderChats() {
  const query = $("chatSearch").value.toLowerCase();

  const filtered = chats.filter(chat => {
    const matchesType =
      currentFilter === "all" || chat.type === currentFilter;

    const matchesSearch =
      chat.name.toLowerCase().includes(query);

    return matchesType && matchesSearch;
  });

  if (!filtered.length) {
    $("chatList").innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">💬</div>
        <h2>Пока нет чатов</h2>
        <p>Создай первую переписку</p>
      </div>`;
    return;
  }

  $("chatList").innerHTML = filtered.map(chat => `
    <button class="chat-item" data-id="${chat.id}">
      <span class="chat-avatar">${chat.type === "channel" ? "📢" :
        chat.type === "group" ? "👥" : "👤"}</span>
      <span class="chat-info">
        <strong>${escapeHTML(chat.name)}</strong>
        <small>${chat.type === "channel" ? "Канал" :
          chat.type === "group" ? "Группа" : "Личный чат"}</small>
      </span>
    </button>
  `).join("");

  document.querySelectorAll(".chat-item").forEach(button => {
    button.addEventListener("click", () => {
      openChat(button.dataset.id);
    });
  });
}

function renderContacts() {
  const query = $("contactSearch").value.toLowerCase();

  const filtered = contacts.filter(contact =>
    contact.name.toLowerCase().includes(query) ||
    contact.phone.toLowerCase().includes(query)
  );

  if (!filtered.length) {
    $("contactList").innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">👥</div>
        <h2>Контактов пока нет</h2>
        <p>Добавь первый контакт</p>
      </div>`;
    return;
  }

  $("contactList").innerHTML = filtered.map(contact => `
    <div class="contact-item">
      <strong>${escapeHTML(contact.name)}</strong>
      <small>${escapeHTML(contact.phone)}</small>
    </div>
  `).join("");
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

document.querySelectorAll(".filter").forEach(button => {
  button.addEventListener("click", () => {
    currentFilter = button.dataset.filter;

    document.querySelectorAll(".filter").forEach(item =>
      item.classList.toggle("active", item === button)
    );

    renderChats();
  });
});

$("chatSearch").addEventListener("input", renderChats);
$("contactSearch").addEventListener("input", renderContacts);

function openModal(title, html) {
  $("modalTitle").textContent = title;
  $("modalContent").innerHTML = html;
  $("modal").hidden = false;
}

function closeModal() {
  $("modal").hidden = true;
}

$("closeModal").addEventListener("click", closeModal);

$("modal").addEventListener("click", event => {
  if (event.target === $("modal")) closeModal();
});

$("newChatButton").addEventListener("click", () => {
  openModal("Создать", `
    <button class="primary-button" data-create="private">Личный чат</button>
    <button class="secondary-button" data-create="group">Группу</button>
    <button class="secondary-button" data-create="channel">Канал</button>
  `);

  $("modalContent").querySelectorAll("[data-create]").forEach(button => {
    button.addEventListener("click", () => {
      createChat(button.dataset.create);
    });
  });
});

function createChat(type) {
  const labels = {
    private: "личный чат",
    group: "группу",
    channel: "канал"
  };

  openModal("Название", `
    <p class="muted">Введите название: ${labels[type]}</p>
    <input id="newChatName" maxlength="50" placeholder="Название">
    <button id="confirmCreate" class="primary-button">Создать</button>
  `);

  $("confirmCreate").addEventListener("click", () => {
    const name = $("newChatName").value.trim();

    if (!name) {
      toast("Введите название");
      return;
    }

    const chat = {
      id: crypto.randomUUID(),
      name,
      type,
      messages: []
    };

    chats.unshift(chat);
    save();
    closeModal();
    renderChats();
    toast("Создано");
  });
}

$("addContactButton").addEventListener("click", () => {
  openModal("Добавить контакт", `
    <label for="contactNameInput">Имя</label>
    <input id="contactNameInput" placeholder="Имя контакта">
    <label for="contactPhoneInput">Номер телефона</label>
    <input id="contactPhoneInput" placeholder="+7...">
    <button id="confirmContact" class="primary-button">Добавить</button>
  `);

  $("confirmContact").addEventListener("click", () => {
    const name = $("contactNameInput").value.trim();
    const phone = $("contactPhoneInput").value.trim();

    if (!name || !phone) {
      toast("Заполните все поля");
      return;
    }

    contacts.push({ name, phone });
    save();
    renderContacts();
    closeModal();
    toast("Контакт добавлен");
  });
});

function openChat(id) {
  currentChat = chats.find(chat => chat.id === id);
  if (!currentChat) return;

  $("roomTitle").textContent = currentChat.name;
  renderMessages();
  switchPage("chatRoomPage");
}

function renderMessages() {
  $("messages").innerHTML = currentChat.messages.map(message => `
    <div class="message">${escapeHTML(message.text)}</div>
  `).join("");

  $("messages").scrollTop = $("messages").scrollHeight;
}

$("messageForm").addEventListener("submit", event => {
  event.preventDefault();

  const text = $("messageInput").value.trim();
  if (!text || !currentChat) return;

  currentChat.messages.push({
    text,
    createdAt: Date.now()
  });

  save();
  $("messageInput").value = "";
  renderMessages();
});

$("backToChats").addEventListener("click", () => {
  currentChat = null;
  switchPage("chatsPage");
});

$("giftsButton").addEventListener("click", () => {
  toast("Раздел подарков появится в следующем обновлении");
});

if (user) {
  showApp();
} else {
  showAuth();
}
