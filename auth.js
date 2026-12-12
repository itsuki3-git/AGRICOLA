(function (global) {
  "use strict";

  var STORAGE_USERS_KEY = "sb_users_v1";
  var STORAGE_SESSION_KEY = "sb_session_v1";

  function readUsers() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_USERS_KEY) || "{}");
    } catch (e) {
      return {};
    }
  }

  function writeUsers(users) {
    localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(users));
  }

  function readSession() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_SESSION_KEY) || "null");
    } catch (e) {
      return null;
    }
  }

  function writeSession(session) {
    if (session) {
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(STORAGE_SESSION_KEY);
    }
  }

  function login(email, password) {
    var cleanEmail = String(email || "").trim().toLowerCase();
    var pw = String(password || "");

    if (!cleanEmail || cleanEmail.indexOf("@") === -1) {
      return { ok: false, error: "有効なメールアドレスを入力してください。" };
    }
    if (pw.length < 4) {
      return { ok: false, error: "パスワードは4文字以上で入力してください。" };
    }

    var users = readUsers();
    var found = users[cleanEmail];
    if (!found || found.password !== pw) {
      return { ok: false, error: "メールアドレスまたはパスワードが正しくありません。" };
    }

    var session = { email: found.email, name: found.name };
    writeSession(session);
    return { ok: true, session: session };
  }

  function register(email, password, displayName) {
    var cleanEmail = String(email || "").trim().toLowerCase();
    var pw = String(password || "");
    var rawName = String(displayName || "").trim();

    if (!cleanEmail || cleanEmail.indexOf("@") === -1) {
      return { ok: false, error: "有効なメールアドレスを入力してください。" };
    }
    if (pw.length < 4) {
      return { ok: false, error: "パスワードは4文字以上で入力してください。" };
    }

    var users = readUsers();
    if (users[cleanEmail]) {
      return { ok: false, error: "このメールアドレスはすでに登録されています。" };
    }

    var name = rawName || cleanEmail.split("@")[0];
    users[cleanEmail] = { email: cleanEmail, password: pw, name: name };
    writeUsers(users);

    var session = { email: cleanEmail, name: name };
    writeSession(session);
    return { ok: true, session: session };
  }

  function logout() {
    writeSession(null);
  }

  function updateDisplayName(email, nextName) {
    var trimmed = String(nextName || "").trim();
    if (!email || !trimmed) return null;

    var users = readUsers();
    var key = email.toLowerCase();
    if (users[key]) {
      users[key].name = trimmed;
      writeUsers(users);
    }

    var current = readSession() || { email: key, name: trimmed };
    current.name = trimmed;
    writeSession(current);
    return current;
  }

  global.BoardAuth = {
    readSession: readSession,
    login: login,
    register: register,
    logout: logout,
    updateDisplayName: updateDisplayName
  };
})(window);