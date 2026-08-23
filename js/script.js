(function () {
  "use strict";

  if (!window.MindoraAuth) return;

  MindoraAuth.initProtectedPage();

  if (document.body.dataset.page === "profile") {
    MindoraAuth.initProfileEdit();
  }
})();
