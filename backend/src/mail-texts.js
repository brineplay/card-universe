'use strict';
// Account email texts in every app language. The site sends the player's chosen language in the
// x-cu-lang header; without it the browser's Accept-Language is used, then English.

const LANGS = ['en', 'ru', 'uk', 'es', 'pt', 'fr', 'de', 'it', 'pl', 'cs'];

const TEXTS = {
  en: {
    verify: ['Verify your Card Universe email', l => `Open this link to verify your email and turn on cloud saves:\n\n${l}\n\nThe link works for 3 days. If you did not create a Card Universe account, ignore this email.`],
    reset: ['Reset your Card Universe password', l => `Open this link to choose a new password:\n\n${l}\n\nThe link works for 1 hour and only once. If you did not ask for this, ignore this email; your password stays the same.`],
    passkey: ['A passkey was added to your Card Universe account', (l, n) => `A passkey (${n}) was just added to your Card Universe account. You can now sign in with Face ID, your fingerprint or your device's screen lock.\n\nIf this was not you, reset your password right away; that signs out every device and removes all passkeys:\n\n${l}`],
  },
  ru: {
    verify: ['Подтвердите почту для Card Universe', l => `Откройте эту ссылку, чтобы подтвердить почту и включить сохранения в облаке:\n\n${l}\n\nСсылка действует 3 дня. Если вы не создавали аккаунт Card Universe, просто проигнорируйте это письмо.`],
    reset: ['Сброс пароля Card Universe', l => `Откройте эту ссылку, чтобы выбрать новый пароль:\n\n${l}\n\nСсылка действует 1 час и только один раз. Если вы этого не запрашивали, проигнорируйте письмо: ваш пароль не изменится.`],
    passkey: ['В ваш аккаунт Card Universe добавлен ключ доступа', (l, n) => `В ваш аккаунт Card Universe только что добавлен ключ доступа (${n}). Теперь можно входить с Face ID, отпечатком пальца или блокировкой экрана устройства.\n\nЕсли это были не вы, сразу сбросьте пароль: это выйдет из аккаунта на всех устройствах и удалит все ключи доступа:\n\n${l}`],
  },
  uk: {
    verify: ['Підтвердьте пошту для Card Universe', l => `Відкрийте це посилання, щоб підтвердити пошту й увімкнути збереження в хмарі:\n\n${l}\n\nПосилання діє 3 дні. Якщо ви не створювали акаунт Card Universe, просто проігноруйте цей лист.`],
    reset: ['Скидання пароля Card Universe', l => `Відкрийте це посилання, щоб вибрати новий пароль:\n\n${l}\n\nПосилання діє 1 годину і лише один раз. Якщо ви цього не запитували, проігноруйте лист: ваш пароль не зміниться.`],
    passkey: ['До вашого акаунта Card Universe додано ключ доступу', (l, n) => `До вашого акаунта Card Universe щойно додано ключ доступу (${n}). Тепер можна входити з Face ID, відбитком пальця або блокуванням екрана пристрою.\n\nЯкщо це були не ви, одразу скиньте пароль: це вийде з акаунта на всіх пристроях і видалить усі ключі доступу:\n\n${l}`],
  },
  es: {
    verify: ['Verifica tu correo de Card Universe', l => `Abre este enlace para verificar tu correo y activar el guardado en la nube:\n\n${l}\n\nEl enlace funciona durante 3 días. Si no creaste una cuenta de Card Universe, ignora este correo.`],
    reset: ['Restablece tu contraseña de Card Universe', l => `Abre este enlace para elegir una contraseña nueva:\n\n${l}\n\nEl enlace funciona durante 1 hora y una sola vez. Si no lo pediste, ignora este correo; tu contraseña no cambia.`],
    passkey: ['Se añadió una llave de acceso a tu cuenta de Card Universe', (l, n) => `Se acaba de añadir una llave de acceso (${n}) a tu cuenta de Card Universe. Ahora puedes entrar con Face ID, tu huella o el bloqueo de pantalla de tu dispositivo.\n\nSi no fuiste tú, restablece tu contraseña ahora mismo; así se cierra la sesión en todos los dispositivos y se eliminan todas las llaves de acceso:\n\n${l}`],
  },
  pt: {
    verify: ['Confirme o seu e-mail do Card Universe', l => `Abra este link para confirmar o seu e-mail e ativar os salvamentos na nuvem:\n\n${l}\n\nO link funciona durante 3 dias. Se não criou uma conta no Card Universe, ignore este e-mail.`],
    reset: ['Redefina a sua palavra-passe do Card Universe', l => `Abra este link para escolher uma nova palavra-passe:\n\n${l}\n\nO link funciona durante 1 hora e só uma vez. Se não pediu isto, ignore este e-mail; a sua palavra-passe continua igual.`],
    passkey: ['Foi adicionada uma chave de acesso à sua conta do Card Universe', (l, n) => `Acabou de ser adicionada uma chave de acesso (${n}) à sua conta do Card Universe. Agora pode entrar com Face ID, impressão digital ou o bloqueio de ecrã do dispositivo.\n\nSe não foi você, redefina já a palavra-passe; isso termina a sessão em todos os dispositivos e remove todas as chaves de acesso:\n\n${l}`],
  },
  fr: {
    verify: ['Confirmez votre e-mail Card Universe', l => `Ouvrez ce lien pour confirmer votre e-mail et activer la sauvegarde dans le cloud :\n\n${l}\n\nLe lien est valable 3 jours. Si vous n’avez pas créé de compte Card Universe, ignorez cet e-mail.`],
    reset: ['Réinitialisez votre mot de passe Card Universe', l => `Ouvrez ce lien pour choisir un nouveau mot de passe :\n\n${l}\n\nLe lien est valable 1 heure et une seule fois. Si vous n’avez rien demandé, ignorez cet e-mail ; votre mot de passe ne change pas.`],
    passkey: ['Une clé d’accès a été ajoutée à votre compte Card Universe', (l, n) => `Une clé d’accès (${n}) vient d’être ajoutée à votre compte Card Universe. Vous pouvez maintenant vous connecter avec Face ID, votre empreinte ou le verrouillage d’écran de votre appareil.\n\nSi ce n’était pas vous, réinitialisez votre mot de passe tout de suite ; cela déconnecte tous les appareils et supprime toutes les clés d’accès :\n\n${l}`],
  },
  de: {
    verify: ['Bestätige deine E-Mail für Card Universe', l => `Öffne diesen Link, um deine E-Mail zu bestätigen und Cloud-Speicherstände einzuschalten:\n\n${l}\n\nDer Link gilt 3 Tage. Wenn du kein Card-Universe-Konto erstellt hast, ignoriere diese E-Mail.`],
    reset: ['Setze dein Card-Universe-Passwort zurück', l => `Öffne diesen Link, um ein neues Passwort zu wählen:\n\n${l}\n\nDer Link gilt 1 Stunde und nur einmal. Wenn du das nicht angefordert hast, ignoriere diese E-Mail; dein Passwort bleibt gleich.`],
    passkey: ['Deinem Card-Universe-Konto wurde ein Passkey hinzugefügt', (l, n) => `Deinem Card-Universe-Konto wurde gerade ein Passkey (${n}) hinzugefügt. Du kannst dich jetzt mit Face ID, deinem Fingerabdruck oder der Bildschirmsperre deines Geräts anmelden.\n\nWarst du das nicht, setze sofort dein Passwort zurück; dadurch werden alle Geräte abgemeldet und alle Passkeys entfernt:\n\n${l}`],
  },
  it: {
    verify: ['Conferma la tua email di Card Universe', l => `Apri questo link per confermare la tua email e attivare i salvataggi nel cloud:\n\n${l}\n\nIl link vale 3 giorni. Se non hai creato un account Card Universe, ignora questa email.`],
    reset: ['Reimposta la password di Card Universe', l => `Apri questo link per scegliere una nuova password:\n\n${l}\n\nIl link vale 1 ora e una sola volta. Se non l’hai chiesto tu, ignora questa email; la tua password non cambia.`],
    passkey: ['È stata aggiunta una passkey al tuo account Card Universe', (l, n) => `È appena stata aggiunta una passkey (${n}) al tuo account Card Universe. Ora puoi accedere con Face ID, l’impronta o il blocco schermo del dispositivo.\n\nSe non sei stato tu, reimposta subito la password: verranno disconnessi tutti i dispositivi e rimosse tutte le passkey:\n\n${l}`],
  },
  pl: {
    verify: ['Potwierdź e-mail w Card Universe', l => `Otwórz ten link, aby potwierdzić e-mail i włączyć zapis w chmurze:\n\n${l}\n\nLink działa przez 3 dni. Jeśli nie zakładałeś konta Card Universe, zignoruj tę wiadomość.`],
    reset: ['Zresetuj hasło do Card Universe', l => `Otwórz ten link, aby ustawić nowe hasło:\n\n${l}\n\nLink działa przez 1 godzinę i tylko raz. Jeśli nie prosiłeś o to, zignoruj tę wiadomość; hasło się nie zmieni.`],
    passkey: ['Do Twojego konta Card Universe dodano klucz dostępu', (l, n) => `Do Twojego konta Card Universe właśnie dodano klucz dostępu (${n}). Możesz teraz logować się przez Face ID, odcisk palca lub blokadę ekranu urządzenia.\n\nJeśli to nie Ty, od razu zresetuj hasło; to wyloguje wszystkie urządzenia i usunie wszystkie klucze dostępu:\n\n${l}`],
  },
  cs: {
    verify: ['Ověř svůj e-mail pro Card Universe', l => `Otevři tento odkaz, abys ověřil e-mail a zapnul ukládání do cloudu:\n\n${l}\n\nOdkaz platí 3 dny. Pokud sis účet Card Universe nezakládal, tento e-mail ignoruj.`],
    reset: ['Obnovení hesla do Card Universe', l => `Otevři tento odkaz a zvol si nové heslo:\n\n${l}\n\nOdkaz platí 1 hodinu a jen jednou. Pokud jsi o to nežádal, tento e-mail ignoruj; heslo zůstane stejné.`],
    passkey: ['K tvému účtu Card Universe byl přidán přístupový klíč', (l, n) => `K tvému účtu Card Universe byl právě přidán přístupový klíč (${n}). Teď se můžeš přihlašovat přes Face ID, otisk prstu nebo zámek obrazovky zařízení.\n\nPokud jsi to nebyl ty, hned si obnov heslo; tím se odhlásí všechna zařízení a odstraní všechny přístupové klíče:\n\n${l}`],
  },
};

function pickLang(req) {
  const h = req && req.headers || {};
  const want = String(h['x-cu-lang'] || '').toLowerCase().slice(0, 2);
  if (LANGS.includes(want)) return want;
  for (const part of String(h['accept-language'] || '').split(',')) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (LANGS.includes(code)) return code;
  }
  return 'en';
}

function mailText(kind, lang, link, extra) {
  const t = (TEXTS[lang] || TEXTS.en)[kind];
  return { subject: t[0], text: t[1](link, extra) };
}

module.exports = { LANGS, pickLang, mailText };
