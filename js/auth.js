(function () {
  "use strict";

  var USERS_KEY = "mindora_users_v1";
  var SESSION_KEY = "mindora_session_v1";
  var THEME_KEY = "mindora_theme_v1";
  var LANDING_PAGE = "1_landingPage.html";
  var HOME_PAGE = "2_dashboard.html";
  var MIN_PASSWORD_LENGTH = 8;

  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function generateId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "user_" + Date.now() + "_" + Math.random().toString(36).slice(2, 9);
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
  }

  function getInitials(name) {
    var parts = String(name || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function getUsers() {
    var users = readJson(USERS_KEY, []);
    return Array.isArray(users) ? users : [];
  }

  function saveUsers(users) {
    writeJson(USERS_KEY, users);
  }

  function findUserByEmail(email) {
    var normalized = String(email || "").trim().toLowerCase();
    return getUsers().find(function (user) {
      return user.email.toLowerCase() === normalized;
    });
  }

  function findUserById(id) {
    return getUsers().find(function (user) {
      return user.id === id;
    });
  }

  function buildSession(user) {
    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      photo: user.photo || null,
      loggedInAt: Date.now(),
    };
  }

  function persistSession(user) {
    writeJson(SESSION_KEY, buildSession(user));
    document.dispatchEvent(new CustomEvent("mindora-auth-change", { detail: { user: user } }));
  }

  function sanitizeUser(user) {
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      photo: user.photo || null,
      bio: user.bio || "",
      university: user.university || "",
      details: user.details || "",
      createdAt: user.createdAt,
    };
  }

  function getSession() {
    var session = readJson(SESSION_KEY, null);
    if (!session || !session.userId) return null;

    var user = findUserById(session.userId);
    if (!user) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }

    return sanitizeUser(user);
  }

  function requireAuth() {
    if (!getSession()) {
      window.location.replace(LANDING_PAGE);
      return false;
    }
    return true;
  }

  function signup(userData) {
    var name = String((userData && userData.name) || "").trim();
    var email = String((userData && userData.email) || "").trim();
    var password = String((userData && userData.password) || "");
    var photo = (userData && userData.photo) || null;

    if (!name) return { ok: false, error: "Name is required." };
    if (!isValidEmail(email)) return { ok: false, error: "Enter a valid email address." };
    if (password.length < MIN_PASSWORD_LENGTH) {
      return { ok: false, error: "Password must be at least " + MIN_PASSWORD_LENGTH + " characters." };
    }
    if (findUserByEmail(email)) return { ok: false, error: "An account with this email already exists." };

    var user = {
      id: generateId(),
      name: name,
      email: email,
      password: password,
      photo: photo,
      bio: "",
      university: "",
      details: "",
      createdAt: Date.now(),
    };

    var users = getUsers();
    users.push(user);
    saveUsers(users);
    persistSession(user);

    return { ok: true, user: sanitizeUser(user) };
  }

  function login(email, password) {
    var normalizedEmail = String(email || "").trim();
    var pass = String(password || "");

    if (!normalizedEmail) return { ok: false, error: "Email is required." };
    if (!pass) return { ok: false, error: "Password is required." };

    var user = findUserByEmail(normalizedEmail);
    if (!user || user.password !== pass) {
      return { ok: false, error: "Invalid email or password." };
    }

    persistSession(user);
    return { ok: true, user: sanitizeUser(user) };
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY);
    document.dispatchEvent(new CustomEvent("mindora-auth-change", { detail: { user: null } }));
    window.location.replace(LANDING_PAGE);
  }

  function updateUser(updates) {
    var session = getSession();
    if (!session) return { ok: false, error: "Not logged in." };

    var users = getUsers();
    var index = users.findIndex(function (user) {
      return user.id === session.id;
    });
    if (index === -1) return { ok: false, error: "User not found." };

    var current = users[index];
    var nextName = updates.name !== undefined ? String(updates.name).trim() : current.name;
    var nextEmail = updates.email !== undefined ? String(updates.email).trim() : current.email;

    if (!nextName) return { ok: false, error: "Name is required." };
    if (!isValidEmail(nextEmail)) return { ok: false, error: "Enter a valid email address." };

    var duplicate = findUserByEmail(nextEmail);
    if (duplicate && duplicate.id !== current.id) {
      return { ok: false, error: "Another account already uses this email." };
    }

    if (updates.password) {
      if (String(updates.password).length < MIN_PASSWORD_LENGTH) {
        return { ok: false, error: "Password must be at least " + MIN_PASSWORD_LENGTH + " characters." };
      }
      current.password = String(updates.password);
    }

    current.name = nextName;
    current.email = nextEmail;
    if (updates.photo !== undefined) current.photo = updates.photo;
    if (updates.bio !== undefined) current.bio = String(updates.bio);
    if (updates.university !== undefined) current.university = String(updates.university);
    if (updates.details !== undefined) current.details = String(updates.details);

    users[index] = current;
    saveUsers(users);
    persistSession(current);

    return { ok: true, user: sanitizeUser(current) };
  }

  function setAvatarElement(el, user) {
    if (!el || !user) return;

    var initials = getInitials(user.name);

    if (user.photo) {
      if (el.tagName !== "IMG") {
        var img = document.createElement("img");
        img.className = el.className.replace(/\s*avatar-initials\s*/g, " ").trim();
        img.alt = user.name;
        el.replaceWith(img);
        el = img;
      }
      el.src = user.photo;
      el.alt = user.name;
      el.classList.remove("avatar-initials");
      el.style.display = "";
      return el;
    }

    if (el.tagName === "IMG") {
      var avatar = document.createElement("div");
      avatar.className = el.className + " avatar-initials";
      avatar.textContent = initials;
      avatar.setAttribute("role", "img");
      avatar.setAttribute("aria-label", user.name);
      el.replaceWith(avatar);
      return avatar;
    }

    el.textContent = initials;
    el.classList.add("avatar-initials");
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", user.name);
    return el;
  }

  function renderUserUI() {
    var user = getSession();
    if (!user) return;

    document.querySelectorAll(".profile-name, [data-mindora-name]").forEach(function (el) {
      el.textContent = user.name;
    });

    document.querySelectorAll(".profile-email, [data-mindora-email]").forEach(function (el) {
      el.textContent = user.email;
    });

    document.querySelectorAll(".profile-img, .profile-large-img, .profile_pic, [data-mindora-avatar]").forEach(function (el) {
      setAvatarElement(el, user);
    });

    document.querySelectorAll("[data-mindora-welcome]").forEach(function (el) {
      el.textContent = "Welcome back, " + user.name + "! 👋🏻";
    });

    document.querySelectorAll("[data-mindora-first-name]").forEach(function (el) {
      el.textContent = user.name.split(/\s+/)[0];
    });

    var profileTitle = document.querySelector(".profile-titles h2");
    if (profileTitle) profileTitle.textContent = user.name;

    var profileEmailLine = document.querySelector(".profile-titles p");
    if (profileEmailLine && !profileEmailLine.classList.contains("university-text")) {
      profileEmailLine.textContent = user.email;
    }

    var universityText = document.querySelector(".university-text");
    if (universityText && user.university) universityText.textContent = user.university;

    var bio = document.querySelector(".profile-bio p");
    if (bio) bio.textContent = user.bio || bio.textContent;
  }

  function initTheme() {
    var saved = localStorage.getItem(THEME_KEY) || "light";
    document.documentElement.setAttribute("data-theme", saved);

    document.querySelectorAll(".icon-btn[title='Toggle Theme']").forEach(function (btn) {
      btn.textContent = saved === "dark" ? "🌙" : "☀️";
      if (btn.dataset.themeBound === "true") return;
      btn.dataset.themeBound = "true";
      btn.addEventListener("click", function () {
        var current = document.documentElement.getAttribute("data-theme") || "light";
        var next = current === "dark" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem(THEME_KEY, next);
        btn.textContent = next === "dark" ? "🌙" : "☀️";
      });
    });
  }

  function wireLogout() {
    document.querySelectorAll(".sidebar-bottom .nav-item, [data-mindora-logout]").forEach(function (link) {
      if (link.dataset.logoutBound === "true") return;
      link.dataset.logoutBound = "true";
      link.addEventListener("click", function (event) {
        event.preventDefault();
        logout();
      });
    });
  }

  function initProtectedPage() {
    if (!requireAuth()) return;
    initTheme();
    renderUserUI();
    wireLogout();
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      if (!file) {
        resolve(null);
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        resolve(reader.result);
      };
      reader.onerror = function () {
        reject(new Error("Could not read the selected file."));
      };
      reader.readAsDataURL(file);
    });
  }

  function showAuthPanel(panelName) {
    var loginPanel = document.getElementById("panel-login");
    var signupPanel = document.getElementById("panel-signup");
    var title = document.getElementById("auth-title");
    var subtitle = document.getElementById("auth-subtitle");

    if (!loginPanel || !signupPanel) return;

    var isSignup = panelName === "signup";
    loginPanel.classList.toggle("is-active", !isSignup);
    signupPanel.classList.toggle("is-active", isSignup);
    loginPanel.hidden = isSignup;
    signupPanel.hidden = !isSignup;

    if (title) title.textContent = isSignup ? "Create account" : "Sign in";
    if (subtitle) {
      subtitle.textContent = isSignup
        ? "Join Mindora with your name, email, and password"
        : "Enter your email and password";
    }
  }

  function openAuthModal(panelName) {
    var modal = document.getElementById("modal-auth");
    if (!modal) return;
    showAuthPanel(panelName || "login");
    modal.hidden = false;
    modal.classList.add("is-open");
  }

  function closeAuthModal() {
    var modal = document.getElementById("modal-auth");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.hidden = true;
  }

  function initLandingAuth() {
    if (getSession()) return;

    var modal = document.getElementById("modal-auth");
    if (!modal) return;

    document.querySelectorAll("[data-open-auth]").forEach(function (trigger) {
      trigger.addEventListener("click", function (event) {
        event.preventDefault();
        openAuthModal(trigger.getAttribute("data-open-auth") || "login");
      });
    });

    modal.querySelectorAll("[data-close-modal]").forEach(function (el) {
      el.addEventListener("click", closeAuthModal);
    });

    var showSignup = document.getElementById("link-show-signup");
    var showLogin = document.getElementById("link-show-login");
    if (showSignup) {
      showSignup.addEventListener("click", function () {
        showAuthPanel("signup");
      });
    }
    if (showLogin) {
      showLogin.addEventListener("click", function () {
        showAuthPanel("login");
      });
    }

    var params = new URLSearchParams(window.location.search);
    if (params.get("signup") !== null) openAuthModal("signup");
    if (params.get("login") !== null) openAuthModal("login");

    var loginForm = document.getElementById("form-login");
    if (loginForm) {
      loginForm.addEventListener("submit", function (event) {
        event.preventDefault();
        var msg = document.getElementById("login-msg");
        var email = loginForm.querySelector('[name="email"]').value;
        var password = loginForm.querySelector('[name="password"]').value;
        var result = login(email, password);
        if (!result.ok) {
          if (msg) msg.textContent = result.error;
          return;
        }
        if (msg) msg.textContent = "";
        window.location.href = HOME_PAGE;
      });
    }

    var signupForm = document.getElementById("form-signup");
    if (signupForm) {
      signupForm.addEventListener("submit", function (event) {
        event.preventDefault();
        var msg = document.getElementById("signup-msg");
        var name = signupForm.querySelector('[name="name"]').value;
        var email = signupForm.querySelector('[name="email"]').value;
        var password = signupForm.querySelector('[name="password"]').value;
        var confirm = signupForm.querySelector('[name="confirm"]');
        var photoInput = signupForm.querySelector('[name="photo"]');

        if (confirm && password !== confirm.value) {
          if (msg) msg.textContent = "Passwords do not match.";
          return;
        }

        readFileAsDataUrl(photoInput && photoInput.files && photoInput.files[0])
          .then(function (photo) {
            var result = signup({ name: name, email: email, password: password, photo: photo });
            if (!result.ok) {
              if (msg) msg.textContent = result.error;
              return;
            }
            if (msg) msg.textContent = "";
            window.location.href = HOME_PAGE;
          })
          .catch(function (err) {
            if (msg) msg.textContent = err.message || "Could not upload photo.";
          });
      });
    }
  }

  function initAuth(options) {
    options = options || {};
    wireLogout();
    renderUserUI();
    initTheme();

    if (typeof options.onLoginSuccess === "function") {
      document.addEventListener("mindora-auth-change", function (event) {
        if (event.detail && event.detail.user) options.onLoginSuccess(event.detail.user);
      });
    }
    if (typeof options.onLogout === "function") {
      document.addEventListener("mindora-auth-change", function (event) {
        if (!event.detail || !event.detail.user) options.onLogout();
      });
    }
  }

  function initProfileEdit() {
    var editBtn = document.querySelector(".btn-edit");
    var modal = document.getElementById("profile-edit-modal");
    if (!editBtn || !modal) return;

    var form = document.getElementById("form-profile-edit");
    var msg = document.getElementById("profile-edit-msg");
    var user = getSession();
    if (!user) return;

    function fillForm() {
      user = getSession();
      if (!user || !form) return;
      form.querySelector('[name="name"]').value = user.name;
      form.querySelector('[name="email"]').value = user.email;
      if (form.querySelector('[name="bio"]')) form.querySelector('[name="bio"]').value = user.bio || "";
      if (form.querySelector('[name="university"]')) {
        form.querySelector('[name="university"]').value = user.university || "";
      }
    }

    editBtn.addEventListener("click", function () {
      fillForm();
      if (msg) msg.textContent = "";
      modal.hidden = false;
      modal.classList.add("is-open");
    });

    modal.querySelectorAll("[data-close-modal]").forEach(function (el) {
      el.addEventListener("click", function () {
        modal.classList.remove("is-open");
        modal.hidden = true;
      });
    });

    if (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var photoInput = form.querySelector('[name="photo"]');
        var payload = {
          name: form.querySelector('[name="name"]').value,
          email: form.querySelector('[name="email"]').value,
          bio: form.querySelector('[name="bio"]') ? form.querySelector('[name="bio"]').value : undefined,
          university: form.querySelector('[name="university"]')
            ? form.querySelector('[name="university"]').value
            : undefined,
        };

        readFileAsDataUrl(photoInput && photoInput.files && photoInput.files[0])
          .then(function (photo) {
            if (photo) payload.photo = photo;
            var result = updateUser(payload);
            if (!result.ok) {
              if (msg) msg.textContent = result.error;
              return;
            }
            if (msg) msg.textContent = "";
            renderUserUI();
            modal.classList.remove("is-open");
            modal.hidden = true;
            if (photoInput) photoInput.value = "";
          })
          .catch(function (err) {
            if (msg) msg.textContent = err.message || "Could not upload photo.";
          });
      });
    }
  }

  window.MindoraAuth = {
    USERS_KEY: USERS_KEY,
    SESSION_KEY: SESSION_KEY,
    THEME_KEY: THEME_KEY,
    LANDING_PAGE: LANDING_PAGE,
    HOME_PAGE: HOME_PAGE,
    signup: signup,
    login: login,
    logout: logout,
    getSession: getSession,
    requireAuth: requireAuth,
    updateUser: updateUser,
    initTheme: initTheme,
    initAuth: initAuth,
    initLandingAuth: initLandingAuth,
    initProtectedPage: initProtectedPage,
    initProfileEdit: initProfileEdit,
    renderUserUI: renderUserUI,
    setAvatarElement: setAvatarElement,
    getInitials: getInitials,
    openAuthModal: openAuthModal,
    closeAuthModal: closeAuthModal,
  };
})();
