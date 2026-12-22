'use strict';
// Phone and browser notifications (Web Push, standard VAPID: free, no Firebase).
//
// Reminders (6.10): the daily reward at 18:00 on the player's clock and the weekend
// Arena cup 10 minutes before it starts. Since 7.2 also new quests (around noon),
// season pass news, and notices about people: private messages, friend requests,
// game invitations, and club news (a clubmate finished a club quest, a club invite,
// a join request for club leaders, a request that was accepted).
//
// The Arena, club and message services queue notices for a player (cu.push_queue,
// db/migrations/017_push_social.sql). The worker here sends them a moment later if
// they still matter: a message still unread, a request or invitation still open.
// Needs VAPID keys (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT); without
// them notifications are off.
//
// Payloads use the Declarative Web Push format (Safari 18.4+ shows them even if the
// service worker is not running) and keep the older fields for sw.js of 6.10–7.1.
const { weekendStarts, weekendId, blockedBy, nameOf, tagFor, path } = require('../arena/service.cjs');

const SOON = 10 * 60000;
const HOUR = 3600000;
const LANGS = ['en', 'ru', 'uk', 'es', 'pt', 'fr', 'de', 'it', 'pl', 'cs'];

// Season pass schedule (pass-core.js): season 1 starts 2026-12-21 00:00 UTC, then
// every season is two calendar months starting 1 March 2027.
const S1 = Date.UTC(2026, 11, 21);
const seasonStart = n => (n <= 1 ? S1 : Date.UTC(2027, 2 + 2 * (n - 2), 1));
const seasonAt = t => { if (t < S1) return 0; let n = 1; while (seasonStart(n + 1) <= t) n++; return n; };

// Texts per language. {name}, {club}, {game}, {coins}, {n}, {text} are filled in.
const TEXTS = {
  en: { test: ['Notifications are on', 'This is how Card Universe lets you know about messages, friends and new quests.'], daily: ['Your daily reward is ready', 'Claim today’s coins and keep your streak going.'], weekend: ['The weekend cup starts soon', 'The Arena knockout cup starts in 10 minutes. Join now, it’s free.'],
    quests: ['New quests are ready', 'Three new daily quests are waiting. Finish them for coins and season XP.'], questsWeek: ['New quests are ready', 'New daily and weekly quests are waiting. Finish them for coins and season XP.'],
    seasonStart: ['A new season has started', 'A new free season pass is here, with new rewards to unlock.'], seasonEnd: ['The season ends in 3 days', 'Claim your season pass rewards before the season ends.'],
    dm: ['{name}', '{text}'], dmMany: ['{name}', '{n} new messages'],
    friendRequest: ['New friend request', '{name} wants to be your friend.'], friendAccepted: ['New friend', '{name} is now your friend.'], inviteReward: ['Invite reward: 300 coins', '{name} joined with your invite and played 5 games. Your coins are waiting.'],
    invite: ['{name} challenges you', '{name} invites you to play {game}. The invitation lasts 10 minutes.'], room: ['{name} invites you to their table', 'Join {name}’s private {game} table.'],
    clubQuest: ['Club quest complete', '{name} finished a {club} quest. Claim your {coins} coins.'], clubQuestOther: ['Club quest complete', '{name} finished a {club} quest. Help with the next one to earn coins.'],
    clubInvite: ['Club invitation', '{name} invites you to join {club}.'], clubRequest: ['Request to join {club}', '{name} wants to join your club.'], clubAccepted: ['Welcome to {club}', 'Your request to join was accepted.'],
    support: ['Reply from Card Universe', 'The team answered your report. Tap to read it.'] },
  ru: { test: ['Уведомления включены', 'Так Card Universe сообщит вам о сообщениях, друзьях и новых заданиях.'], daily: ['Ежедневная награда ждёт', 'Заберите сегодняшние монеты и не прерывайте серию.'], weekend: ['Скоро кубок выходного дня', 'Турнир на выбывание в Арене начнётся через 10 минут. Участие бесплатное.'],
    quests: ['Новые задания готовы', 'Вас ждут три новых ежедневных задания. Выполняйте их ради монет и опыта сезона.'], questsWeek: ['Новые задания готовы', 'Вас ждут новые ежедневные и еженедельные задания. Выполняйте их ради монет и опыта сезона.'],
    seasonStart: ['Начался новый сезон', 'Новый бесплатный сезонный пропуск уже здесь, с новыми наградами.'], seasonEnd: ['Сезон закончится через 3 дня', 'Заберите награды сезонного пропуска, пока сезон не закончился.'],
    dm: ['{name}', '{text}'], dmMany: ['{name}', 'Новых сообщений: {n}'],
    friendRequest: ['Новая заявка в друзья', '{name} хочет добавить вас в друзья.'], friendAccepted: ['Новый друг', '{name} теперь ваш друг.'], inviteReward: ['Награда за приглашение: 300 монет', '{name} пришёл(-ла) по вашему приглашению и сыграл(а) 5 игр. Монеты уже ждут вас.'],
    invite: ['{name} вызывает вас', '{name} приглашает вас сыграть: {game}. Приглашение действует 10 минут.'], room: ['{name} зовёт вас за свой стол', 'Присоединяйтесь к закрытому столу {name}: {game}.'],
    clubQuest: ['Задание клуба выполнено', '{name} выполнил(а) задание клуба «{club}». Заберите {coins} монет.'], clubQuestOther: ['Задание клуба выполнено', '{name} выполнил(а) задание клуба «{club}». Помогите со следующим, чтобы получить монеты.'],
    clubInvite: ['Приглашение в клуб', '{name} приглашает вас в клуб «{club}».'], clubRequest: ['Заявка в клуб «{club}»', '{name} хочет вступить в ваш клуб.'], clubAccepted: ['Добро пожаловать в «{club}»', 'Вашу заявку на вступление приняли.'],
    support: ['Ответ от Card Universe', 'Команда ответила на ваше обращение. Нажмите, чтобы прочитать.'] },
  uk: { test: ['Сповіщення увімкнено', 'Так Card Universe повідомить вас про повідомлення, друзів і нові завдання.'], daily: ['Щоденна нагорода чекає', 'Заберіть сьогоднішні монети й не переривайте серію.'], weekend: ['Скоро кубок вихідного дня', 'Турнір на вибування в Арені почнеться за 10 хвилин. Участь безкоштовна.'],
    quests: ['Нові завдання готові', 'На вас чекають три нові щоденні завдання. Виконуйте їх заради монет і досвіду сезону.'], questsWeek: ['Нові завдання готові', 'На вас чекають нові щоденні й щотижневі завдання. Виконуйте їх заради монет і досвіду сезону.'],
    seasonStart: ['Почався новий сезон', 'Новий безкоштовний сезонний пропуск уже тут, з новими нагородами.'], seasonEnd: ['Сезон закінчиться за 3 дні', 'Заберіть нагороди сезонного пропуску, поки сезон не закінчився.'],
    dm: ['{name}', '{text}'], dmMany: ['{name}', 'Нових повідомлень: {n}'],
    friendRequest: ['Новий запит у друзі', '{name} хоче додати вас у друзі.'], friendAccepted: ['Новий друг', '{name} тепер ваш друг.'], inviteReward: ['Нагорода за запрошення: 300 монет', '{name} прийшов(-ла) за вашим запрошенням і зіграв(-ла) 5 ігор. Монети вже чекають на вас.'],
    invite: ['{name} викликає вас', '{name} запрошує вас зіграти: {game}. Запрошення діє 10 хвилин.'], room: ['{name} кличе вас за свій стіл', 'Приєднуйтеся до закритого столу {name}: {game}.'],
    clubQuest: ['Завдання клубу виконано', '{name} виконав(-ла) завдання клубу «{club}». Заберіть {coins} монет.'], clubQuestOther: ['Завдання клубу виконано', '{name} виконав(-ла) завдання клубу «{club}». Допоможіть із наступним, щоб отримати монети.'],
    clubInvite: ['Запрошення до клубу', '{name} запрошує вас до клубу «{club}».'], clubRequest: ['Заявка до клубу «{club}»', '{name} хоче вступити до вашого клубу.'], clubAccepted: ['Ласкаво просимо до «{club}»', 'Вашу заявку на вступ прийняли.'],
    support: ['Відповідь від Card Universe', 'Команда відповіла на ваше звернення. Натисніть, щоб прочитати.'] },
  es: { test: ['Las notificaciones están activadas', 'Así te avisará Card Universe de mensajes, amigos y nuevas misiones.'], daily: ['Tu recompensa diaria está lista', 'Reclama las monedas de hoy y mantén tu racha.'], weekend: ['La copa del fin de semana empieza pronto', 'La copa eliminatoria de la Arena empieza en 10 minutos. Únete gratis.'],
    quests: ['Nuevas misiones listas', 'Te esperan tres nuevas misiones diarias. Complétalas para ganar monedas y XP de temporada.'], questsWeek: ['Nuevas misiones listas', 'Te esperan nuevas misiones diarias y semanales. Complétalas para ganar monedas y XP de temporada.'],
    seasonStart: ['Ha empezado una nueva temporada', 'Ya está aquí un nuevo pase de temporada gratis, con nuevas recompensas.'], seasonEnd: ['La temporada termina en 3 días', 'Reclama las recompensas del pase antes de que termine la temporada.'],
    dm: ['{name}', '{text}'], dmMany: ['{name}', '{n} mensajes nuevos'],
    friendRequest: ['Nueva solicitud de amistad', '{name} quiere ser tu amigo.'], friendAccepted: ['Nuevo amigo', '{name} ahora es tu amigo.'], inviteReward: ['Premio por invitar: 300 monedas', '{name} se unió con tu invitación y jugó 5 partidas. Tus monedas te esperan.'],
    invite: ['{name} te desafía', '{name} te invita a jugar a {game}. La invitación dura 10 minutos.'], room: ['{name} te invita a su mesa', 'Únete a la mesa privada de {name}: {game}.'],
    clubQuest: ['Misión del club completada', '{name} completó una misión de {club}. Reclama tus {coins} monedas.'], clubQuestOther: ['Misión del club completada', '{name} completó una misión de {club}. Ayuda con la próxima para ganar monedas.'],
    clubInvite: ['Invitación a un club', '{name} te invita a unirte a {club}.'], clubRequest: ['Solicitud para unirse a {club}', '{name} quiere unirse a tu club.'], clubAccepted: ['Bienvenido a {club}', 'Se aceptó tu solicitud para unirte.'],
    support: ['Respuesta de Card Universe', 'El equipo respondió a tu reporte. Toca para leerlo.'] },
  pt: { test: ['As notificações estão ativadas', 'É assim que o Card Universe avisa você sobre mensagens, amigos e novas missões.'], daily: ['A sua recompensa diária está pronta', 'Receba as moedas de hoje e mantenha a sequência.'], weekend: ['A taça de fim de semana começa em breve', 'A taça eliminatória da Arena começa daqui a 10 minutos. Entre já, é grátis.'],
    quests: ['Novas missões prontas', 'Três novas missões diárias esperam por você. Conclua-as para ganhar moedas e XP da temporada.'], questsWeek: ['Novas missões prontas', 'Novas missões diárias e semanais esperam por você. Conclua-as para ganhar moedas e XP da temporada.'],
    seasonStart: ['Começou uma nova temporada', 'Chegou um novo passe de temporada grátis, com novas recompensas.'], seasonEnd: ['A temporada termina em 3 dias', 'Receba as recompensas do passe antes de a temporada terminar.'],
    dm: ['{name}', '{text}'], dmMany: ['{name}', '{n} mensagens novas'],
    friendRequest: ['Novo pedido de amizade', '{name} quer ser seu amigo.'], friendAccepted: ['Novo amigo', '{name} agora é seu amigo.'], inviteReward: ['Prémio de convite: 300 moedas', '{name} entrou com o seu convite e jogou 5 jogos. As suas moedas estão à espera.'],
    invite: ['{name} desafia você', '{name} convida você para jogar {game}. O convite vale por 10 minutos.'], room: ['{name} convida você para a mesa', 'Entre na mesa privada de {name}: {game}.'],
    clubQuest: ['Missão do clube concluída', '{name} concluiu uma missão de {club}. Receba as suas {coins} moedas.'], clubQuestOther: ['Missão do clube concluída', '{name} concluiu uma missão de {club}. Ajude na próxima para ganhar moedas.'],
    clubInvite: ['Convite para um clube', '{name} convida você para entrar em {club}.'], clubRequest: ['Pedido para entrar em {club}', '{name} quer entrar no seu clube.'], clubAccepted: ['Bem-vindo a {club}', 'O seu pedido para entrar foi aceito.'],
    support: ['Resposta da Card Universe', 'A equipe respondeu ao seu relato. Toque para ler.'] },
  fr: { test: ['Les notifications sont activées', 'Voici comment Card Universe vous préviendra des messages, des amis et des nouvelles quêtes.'], daily: ['Votre récompense du jour est prête', 'Récupérez les pièces du jour et gardez votre série.'], weekend: ['La coupe du week-end commence bientôt', 'La coupe à élimination de l’Arène commence dans 10 minutes. Inscription gratuite.'],
    quests: ['De nouvelles quêtes sont prêtes', 'Trois nouvelles quêtes du jour vous attendent. Terminez-les pour gagner des pièces et de l’XP de saison.'], questsWeek: ['De nouvelles quêtes sont prêtes', 'De nouvelles quêtes du jour et de la semaine vous attendent. Terminez-les pour gagner des pièces et de l’XP de saison.'],
    seasonStart: ['Une nouvelle saison commence', 'Un nouveau passe de saison gratuit est arrivé, avec de nouvelles récompenses.'], seasonEnd: ['La saison se termine dans 3 jours', 'Récupérez les récompenses du passe avant la fin de la saison.'],
    dm: ['{name}', '{text}'], dmMany: ['{name}', '{n} nouveaux messages'],
    friendRequest: ['Nouvelle demande d’ami', '{name} veut devenir votre ami.'], friendAccepted: ['Nouvel ami', '{name} est maintenant votre ami.'], inviteReward: ['Récompense d’invitation : 300 pièces', '{name} a rejoint le jeu avec votre invitation et a joué 5 parties. Vos pièces vous attendent.'],
    invite: ['{name} vous défie', '{name} vous invite à jouer à {game}. L’invitation dure 10 minutes.'], room: ['{name} vous invite à sa table', 'Rejoignez la table privée de {name} : {game}.'],
    clubQuest: ['Quête de club terminée', '{name} a terminé une quête de {club}. Récupérez vos {coins} pièces.'], clubQuestOther: ['Quête de club terminée', '{name} a terminé une quête de {club}. Aidez pour la prochaine afin de gagner des pièces.'],
    clubInvite: ['Invitation dans un club', '{name} vous invite à rejoindre {club}.'], clubRequest: ['Demande pour rejoindre {club}', '{name} veut rejoindre votre club.'], clubAccepted: ['Bienvenue dans {club}', 'Votre demande d’adhésion a été acceptée.'],
    support: ['Réponse de Card Universe', 'L’équipe a répondu à votre signalement. Touchez pour le lire.'] },
  de: { test: ['Benachrichtigungen sind an', 'So meldet sich Card Universe bei Nachrichten, Freunden und neuen Aufgaben.'], daily: ['Deine Tagesbelohnung ist bereit', 'Hol dir die Münzen von heute und halte deine Serie.'], weekend: ['Der Wochenend-Cup beginnt gleich', 'Der K.-o.-Cup in der Arena beginnt in 10 Minuten. Mach kostenlos mit.'],
    quests: ['Neue Aufgaben sind da', 'Drei neue Tagesaufgaben warten auf dich. Erledige sie für Münzen und Saison-EP.'], questsWeek: ['Neue Aufgaben sind da', 'Neue Tages- und Wochenaufgaben warten auf dich. Erledige sie für Münzen und Saison-EP.'],
    seasonStart: ['Eine neue Saison hat begonnen', 'Ein neuer kostenloser Saisonpass ist da, mit neuen Belohnungen.'], seasonEnd: ['Die Saison endet in 3 Tagen', 'Hol dir deine Saisonpass-Belohnungen, bevor die Saison endet.'],
    dm: ['{name}', '{text}'], dmMany: ['{name}', '{n} neue Nachrichten'],
    friendRequest: ['Neue Freundschaftsanfrage', '{name} möchte mit dir befreundet sein.'], friendAccepted: ['Neuer Freund', '{name} ist jetzt dein Freund.'], inviteReward: ['Einladungsbelohnung: 300 Münzen', '{name} ist über deine Einladung beigetreten und hat 5 Spiele gespielt. Deine Münzen warten.'],
    invite: ['{name} fordert dich heraus', '{name} lädt dich zu {game} ein. Die Einladung gilt 10 Minuten.'], room: ['{name} lädt dich an den Tisch ein', 'Setz dich an den privaten Tisch von {name}: {game}.'],
    clubQuest: ['Club-Aufgabe geschafft', '{name} hat eine Aufgabe von {club} erledigt. Hol dir deine {coins} Münzen.'], clubQuestOther: ['Club-Aufgabe geschafft', '{name} hat eine Aufgabe von {club} erledigt. Hilf bei der nächsten mit, um Münzen zu verdienen.'],
    clubInvite: ['Club-Einladung', '{name} lädt dich in den Club {club} ein.'], clubRequest: ['Beitrittsanfrage für {club}', '{name} möchte deinem Club beitreten.'], clubAccepted: ['Willkommen bei {club}', 'Deine Beitrittsanfrage wurde angenommen.'],
    support: ['Antwort von Card Universe', 'Das Team hat auf deine Meldung geantwortet. Tippe, um sie zu lesen.'] },
  it: { test: ['Le notifiche sono attive', 'Così Card Universe ti avviserà di messaggi, amici e nuove missioni.'], daily: ['La ricompensa giornaliera è pronta', 'Riscatta le monete di oggi e mantieni la serie.'], weekend: ['La coppa del weekend inizia a breve', 'La coppa a eliminazione dell’Arena inizia tra 10 minuti. Partecipa gratis.'],
    quests: ['Nuove missioni pronte', 'Ti aspettano tre nuove missioni giornaliere. Completale per monete e XP stagionali.'], questsWeek: ['Nuove missioni pronte', 'Ti aspettano nuove missioni giornaliere e settimanali. Completale per monete e XP stagionali.'],
    seasonStart: ['È iniziata una nuova stagione', 'È arrivato un nuovo pass stagionale gratuito, con nuove ricompense.'], seasonEnd: ['La stagione finisce tra 3 giorni', 'Riscatta le ricompense del pass prima che la stagione finisca.'],
    dm: ['{name}', '{text}'], dmMany: ['{name}', '{n} nuovi messaggi'],
    friendRequest: ['Nuova richiesta di amicizia', '{name} vuole essere tuo amico.'], friendAccepted: ['Nuovo amico', '{name} ora è tuo amico.'], inviteReward: ['Premio invito: 300 monete', '{name} è arrivato con il tuo invito e ha giocato 5 partite. Le tue monete ti aspettano.'],
    invite: ['{name} ti sfida', '{name} ti invita a giocare a {game}. L’invito dura 10 minuti.'], room: ['{name} ti invita al suo tavolo', 'Unisciti al tavolo privato di {name}: {game}.'],
    clubQuest: ['Missione del club completata', '{name} ha completato una missione di {club}. Riscatta le tue {coins} monete.'], clubQuestOther: ['Missione del club completata', '{name} ha completato una missione di {club}. Aiuta nella prossima per guadagnare monete.'],
    clubInvite: ['Invito in un club', '{name} ti invita a entrare in {club}.'], clubRequest: ['Richiesta di entrare in {club}', '{name} vuole entrare nel tuo club.'], clubAccepted: ['Benvenuto in {club}', 'La tua richiesta di entrare è stata accettata.'],
    support: ['Risposta da Card Universe', 'Il team ha risposto alla tua segnalazione. Tocca per leggerla.'] },
  pl: { test: ['Powiadomienia są włączone', 'Tak Card Universe da ci znać o wiadomościach, znajomych i nowych zadaniach.'], daily: ['Dzienna nagroda czeka', 'Odbierz dzisiejsze monety i nie przerywaj serii.'], weekend: ['Weekendowy puchar zaraz się zacznie', 'Turniej pucharowy na Arenie zaczyna się za 10 minut. Udział jest darmowy.'],
    quests: ['Nowe zadania są gotowe', 'Czekają trzy nowe zadania dzienne. Wykonaj je, aby zdobyć monety i XP sezonu.'], questsWeek: ['Nowe zadania są gotowe', 'Czekają nowe zadania dzienne i tygodniowe. Wykonaj je, aby zdobyć monety i XP sezonu.'],
    seasonStart: ['Zaczął się nowy sezon', 'Jest już nowa darmowa przepustka sezonowa z nowymi nagrodami.'], seasonEnd: ['Sezon kończy się za 3 dni', 'Odbierz nagrody z przepustki, zanim sezon się skończy.'],
    dm: ['{name}', '{text}'], dmMany: ['{name}', 'Nowe wiadomości: {n}'],
    friendRequest: ['Nowe zaproszenie do znajomych', '{name} chce zostać twoim znajomym.'], friendAccepted: ['Nowy znajomy', '{name} jest teraz twoim znajomym.'], inviteReward: ['Nagroda za zaproszenie: 300 monet', '{name} dołączył(a) z twojego zaproszenia i rozegrał(a) 5 gier. Twoje monety czekają.'],
    invite: ['{name} rzuca ci wyzwanie', '{name} zaprasza cię do gry: {game}. Zaproszenie jest ważne 10 minut.'], room: ['{name} zaprasza cię do stołu', 'Dołącz do prywatnego stołu gracza {name}: {game}.'],
    clubQuest: ['Zadanie klubu wykonane', '{name} wykonał(a) zadanie klubu {club}. Odbierz {coins} monet.'], clubQuestOther: ['Zadanie klubu wykonane', '{name} wykonał(a) zadanie klubu {club}. Pomóż przy następnym, aby zdobyć monety.'],
    clubInvite: ['Zaproszenie do klubu', '{name} zaprasza cię do klubu {club}.'], clubRequest: ['Prośba o dołączenie do {club}', '{name} chce dołączyć do twojego klubu.'], clubAccepted: ['Witaj w {club}', 'Twoja prośba o dołączenie została przyjęta.'],
    support: ['Odpowiedź od Card Universe', 'Zespół odpowiedział na twoje zgłoszenie. Stuknij, aby przeczytać.'] },
  cs: { test: ['Oznámení jsou zapnutá', 'Takhle tě Card Universe upozorní na zprávy, přátele a nové úkoly.'], daily: ['Denní odměna je připravená', 'Vyzvedni si dnešní mince a udrž svou sérii.'], weekend: ['Víkendový pohár brzy začne', 'Vyřazovací pohár v Aréně začne za 10 minut. Účast je zdarma.'],
    quests: ['Nové úkoly jsou připravené', 'Čekají tě tři nové denní úkoly. Splň je a získej mince a sezónní XP.'], questsWeek: ['Nové úkoly jsou připravené', 'Čekají tě nové denní a týdenní úkoly. Splň je a získej mince a sezónní XP.'],
    seasonStart: ['Začala nová sezóna', 'Je tu nová bezplatná sezónní permanentka s novými odměnami.'], seasonEnd: ['Sezóna končí za 3 dny', 'Vyzvedni si odměny z permanentky, než sezóna skončí.'],
    dm: ['{name}', '{text}'], dmMany: ['{name}', 'Nové zprávy: {n}'],
    friendRequest: ['Nová žádost o přátelství', '{name} se s tebou chce přátelit.'], friendAccepted: ['Nový přítel', '{name} je teď tvůj přítel.'], inviteReward: ['Odměna za pozvánku: 300 mincí', '{name} se připojil(a) přes tvou pozvánku a odehrál(a) 5 her. Mince na tebe čekají.'],
    invite: ['{name} tě vyzývá', '{name} tě zve ke hře {game}. Pozvánka platí 10 minut.'], room: ['{name} tě zve ke stolu', 'Přidej se k soukromému stolu hráče {name}: {game}.'],
    clubQuest: ['Klubový úkol splněn', '{name} splnil(a) úkol klubu {club}. Vyzvedni si {coins} mincí.'], clubQuestOther: ['Klubový úkol splněn', '{name} splnil(a) úkol klubu {club}. Pomoz s dalším a získej mince.'],
    clubInvite: ['Pozvánka do klubu', '{name} tě zve do klubu {club}.'], clubRequest: ['Žádost o vstup do {club}', '{name} chce vstoupit do tvého klubu.'], clubAccepted: ['Vítej v klubu {club}', 'Tvoje žádost o vstup byla přijata.'],
    support: ['Odpověď od Card Universe', 'Tým odpověděl na tvé hlášení. Klepni a přečti si ji.'] },
};

// Arena game names as the app shows them in each language.
const GAME_NAMES = {
  durak: { en: 'Durak', ru: 'Дурак', uk: 'Дурень' },
  uno: {},
  eights: { en: 'Crazy Eights', ru: 'Безумные восьмёрки', uk: 'Шалені вісімки', es: 'Ochos locos', pt: 'Oitos malucos', fr: 'Huit américain', de: 'Verrückte Achten', it: 'Otto matti', pl: 'Szalone ósemki', cs: 'Bláznivé osmičky' },
  fish: { en: 'Go Fish', ru: 'Рыбалка', uk: 'Риболовля', es: 'Pesca', pt: 'Pesca', fr: 'Pêche', de: 'Angeln', it: 'Pesca', pl: 'Piotruś rybak', cs: 'Rybičky' },
  nine: { en: 'Devyatka', ru: 'Девятка', uk: 'Дев’ятка', es: 'Nueve', pt: 'Nove', fr: 'Neuf', de: 'Neuner', it: 'Nove', pl: 'Dziewiątka', cs: 'Devítka' },
  101: { en: '101' },
  rummy: { en: 'Rummy', ru: 'Рамми', uk: 'Ремі', fr: 'Rami', de: 'Rommé', it: 'Ramino', pl: 'Remik', cs: 'Žolíky' },
};
function gameName(game, lang) {
  const g = String(game || '');
  const k = g.startsWith('durak') ? 'durak' : g === 'classic' ? 'uno' : g;
  const n = GAME_NAMES[k];
  if (!n) return 'Card Universe';
  return n[lang] || n.en || (k === 'uno' ? 'UNO' : k);
}

const langOf = l => (LANGS.includes(l) ? l : 'en');
// Names and message text come from players: no control characters, short.
const plain = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (v[k] !== undefined ? String(v[k]) : ''));

// The page a notification opens, relative to the site.
const PAGES = {
  test: () => 'settings.html', daily: () => 'index.html', weekend: () => 'arena.html#weekend', quests: () => 'index.html', questsWeek: () => 'index.html',
  seasonStart: () => 'pass.html', seasonEnd: () => 'pass.html',
  dm: v => 'arena.html?dm=' + v.tag + '#messages', dmMany: v => 'arena.html?dm=' + v.tag + '#messages',
  friendRequest: () => 'arena.html#friends', friendAccepted: () => 'arena.html#friends', inviteReward: () => 'friends.html#invite', invite: () => 'arena.html#friends', room: () => 'arena.html#friends',
  clubQuest: () => 'clubs.html#quests', clubQuestOther: () => 'clubs.html#quests', clubInvite: () => 'clubs.html#find', clubRequest: () => 'clubs.html#members', clubAccepted: () => 'clubs.html#club',
  support: v => 'support.html#report-' + v.id,
};
// Notifications with the same tag replace each other on the device.
const TAGS = {
  test: () => 'cu-test', daily: () => 'cu-daily', weekend: () => 'cu-weekend', quests: () => 'cu-quests', questsWeek: () => 'cu-quests', seasonStart: () => 'cu-season', seasonEnd: () => 'cu-season',
  dm: v => 'cu-dm-' + v.tag, dmMany: v => 'cu-dm-' + v.tag, friendRequest: v => 'cu-friend-' + v.tag, friendAccepted: v => 'cu-friend-' + v.tag, inviteReward: v => 'cu-invite-reward-' + v.tag,
  invite: v => 'cu-invite-' + v.tag, room: v => 'cu-invite-' + v.tag, clubQuest: v => 'cu-clubq-' + v.key, clubQuestOther: v => 'cu-clubq-' + v.key,
  clubInvite: v => 'cu-club-' + v.clubId, clubRequest: v => 'cu-clubreq-' + v.clubId, clubAccepted: v => 'cu-club-' + v.clubId,
  support: v => 'cu-support-' + v.id,
};

function message(kind, lang, siteUrl, vars = {}) {
  const l = langOf(lang), t = (TEXTS[l] || TEXTS.en)[kind] || TEXTS.en[kind];
  const v = { ...vars, game: vars.game ? gameName(vars.game, l) : '' };
  const title = plain(fill(t[0], v), 120) || 'Card Universe', body = plain(fill(t[1], v), 240);
  const url = siteUrl + PAGES[kind](v), tag = TAGS[kind](v);
  return {
    // Declarative Web Push (RFC 8030 homage number): Safari shows this by itself.
    web_push: 8030,
    notification: { title, body, navigate: url, tag, lang: l, silent: false },
    // Read by sw.js (all versions).
    title, body, url, tag,
  };
}

function createPush({ cfg, db, arenaStore = null, clubStore = null, sender = null, log = console }) {
  const keys = cfg.push || {};
  let send = sender;
  if (!send && keys.publicKey && keys.privateKey) {
    const webpush = require('web-push');
    const ok = v => /^(https:|mailto:)/.test(v || '');
    const subject = ok(keys.subject) ? keys.subject : ok(cfg.siteUrl) ? cfg.siteUrl : 'mailto:support@carduniverse.app';
    try {
      webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
      // Messages and invitations go out with high urgency (phones in power saving
      // still wake for them); a notice older than its use is dropped by the push service.
      send = (sub, payload, opts = {}) => webpush.sendNotification(sub, payload, { TTL: opts.ttl || 3 * 3600, urgency: opts.urgency || 'normal', topic: opts.topic });
    } catch (e) { log.error('[push] notifications off, VAPID keys rejected:', e.message); }
  }
  const enabled = !!(send && keys.publicKey);

  async function deliverOne(r, payload, opts) {
    try { await send({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, JSON.stringify(payload), opts); return 1; }
    catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.arena(c => c.query('select cu.push_drop($1)', [r.endpoint])).catch(() => {});
      else log.error('[push] send failed:', e && (e.statusCode || e.message));
      return 0;
    }
  }
  async function deliver(rows, kind, vars, opts) {
    let sent = 0;
    for (const r of rows) sent += await deliverOne(r, message(kind, r.lang, cfg.siteUrl, vars), opts);
    return sent;
  }
  async function drain(sql, params, kind, vars) {
    let n = 0;
    for (;;) {
      const rows = (await db.arena(c => c.query(sql, params))).rows;
      n += await deliver(rows, kind, vars);
      if (rows.length < 200) return n;
    }
  }

  // One pass of the reminder worker. Safe to run every minute on every instance.
  async function tick(now = Date.now()) {
    const out = { daily: 0, weekend: 0, quests: 0, season: 0 };
    if (!enabled) return out;
    out.daily = await drain('select * from cu.push_due_daily($1, 200)', [new Date(now)], 'daily');
    const start = weekendStarts(now).find(t => t > now && t - now <= SOON);
    if (start) out.weekend = await drain('select * from cu.push_due_weekend($1, 200)', [weekendId(start)], 'weekend');
    const monday = new Date(now).getUTCDay() === 1;
    out.quests = await drain('select * from cu.push_due_quests($1, 200)', [new Date(now)], monday ? 'questsWeek' : 'quests');
    // Season pass: a new season (its first 36 hours, from noon on the device's
    // clock) and its last days (from 18:00, about three days before it ends).
    const n = seasonAt(now);
    if (n >= 1 && now < seasonStart(n) + 36 * HOUR) out.season += await drain('select * from cu.push_due_season($1, $2, 12, 200)', [new Date(now), 's' + n + '-start'], 'seasonStart');
    const end = seasonStart(n + 1);
    if (n >= 1 && now >= end - 84 * HOUR && now < end - 60 * HOUR) out.season += await drain('select * from cu.push_due_season($1, $2, 18, 200)', [new Date(now), 's' + n + '-end'], 'seasonEnd');
    return out;
  }

  // ---- notices about people -------------------------------------------------------
  // What a queued notice becomes, or null when it no longer matters.
  const read = async p => (arenaStore ? arenaStore.read(p) : null);
  async function prepare(n) {
    const d = n.data || {};
    if (n.topic === 'messages' && d.t === 'support') {
      // 7.4: a reply from the team to the player's report (src/support.js), while still unread.
      const r = (await db.arena(c => c.query('select 1 from cu.support_reports where id = $1 and uid = $2 and player_unread', [Number(d.id) || 0, n.uid]))).rows[0];
      return r ? { kind: 'support', vars: { id: Number(d.id) }, opts: { ttl: 7 * 86400 } } : null;
    }
    if (n.topic === 'messages') {
      const me = await read(path.p(n.uid));
      if (me && blockedBy(me, d.from)) return null;
      const r = (await db.arena(c => c.query(
        `select count(*)::int as n, (array_agg(body order by id desc))[1] as last from cu.direct_messages
          where to_uid = $1 and from_uid = $2 and read_at is null and at > now() - interval '1 day'`, [n.uid, d.from]))).rows[0];
      if (!r || !r.n) return null;
      const other = await read(path.p(d.from));
      const vars = { name: plain(nameOf(d.from, other), 24), tag: tagFor(d.from), text: plain(String(r.last || '').startsWith('\u0001replay:') ? '🎬 Replay' : r.last, 160), n: r.n };
      return { kind: r.n > 1 ? 'dmMany' : 'dm', vars, opts: { urgency: 'high', ttl: 86400 } };
    }
    if (n.topic === 'friends') {
      const vars = { name: plain(d.name, 24), tag: tagFor(d.from) };
      if (d.t === 'friendRequest') {
        const me = await read(path.p(n.uid));
        if (!me || !(me.requests || []).some(x => x.uid === d.from)) return null;
        return { kind: 'friendRequest', vars, opts: { ttl: 7 * 86400 } };
      }
      if (d.t === 'inviteReward') return { kind: 'inviteReward', vars, opts: { ttl: 7 * 86400 } };
      return d.t === 'friendAccepted' ? { kind: 'friendAccepted', vars, opts: { ttl: 7 * 86400 } } : null;
    }
    if (n.topic === 'challenges') {
      const me = await read(path.p(n.uid));
      const inv = (me?.invites || []).find(x => x.uid === d.from && x.expires > Date.now() && (d.t === 'room' ? x.room === d.room : !x.room));
      if (!inv) return null;
      const ttl = Math.max(60, Math.min(3600, Math.round((inv.expires - Date.now()) / 1000)));
      return { kind: d.t === 'room' ? 'room' : 'invite', vars: { name: plain(d.name, 24), tag: tagFor(d.from), game: d.game }, opts: { urgency: 'high', ttl } };
    }
    if (n.topic === 'club') {
      const vars = { name: plain(d.name, 24), club: plain(d.clubName, 24) || 'Club', coins: Number(d.coins) || 0, key: plain(n.key, 80), clubId: plain(d.club, 40) };
      if (d.t === 'clubQuest') return { kind: d.helped ? 'clubQuest' : 'clubQuestOther', vars, opts: { ttl: 6 * 3600 } };
      if (d.t === 'clubRequest' && clubStore) {
        const c = await clubStore.read('clubs/' + d.club).catch(() => null);
        if (!c || !(c.requests || []).some(x => x.uid === d.from)) return null;
      }
      if (d.t === 'clubInvite' || d.t === 'clubRequest' || d.t === 'clubAccepted') return { kind: d.t, vars, opts: { ttl: 86400 } };
    }
    return null;
  }

  async function social() {
    const out = { taken: 0, sent: 0 };
    if (!enabled) return out;
    for (;;) {
      const rows = (await db.arena(c => c.query('select * from cu.push_take(100)'))).rows;
      out.taken += rows.length;
      for (const n of rows) {
        let m = null;
        try { m = await prepare(n); } catch (e) { log.error('[push] notice check failed:', e.message); }
        if (!m) continue;
        const targets = (await db.arena(c => c.query('select * from cu.push_targets($1, $2)', [n.uid, n.topic]))).rows;
        for (const r of targets) out.sent += await deliverOne(r, message(m.kind, r.lang, cfg.siteUrl, m.vars), m.opts);
      }
      if (rows.length < 100) return out;
    }
  }

  // The Settings test button: one notification to one device.
  async function test(endpoint, lang) {
    if (!enabled) return 0;
    const r = (await db.arena(c => c.query('select * from cu.push_device($1)', [endpoint]))).rows[0];
    if (!r) return 0;
    return deliverOne(r, message('test', LANGS.includes(lang) ? lang : r.lang, cfg.siteUrl), { urgency: 'high', ttl: 600 });
  }

  let timer = null, fast = null, busy = false;
  function start() {
    if (!enabled || timer) return;
    const run = () => tick().catch(e => log.error('[push] tick failed:', e.message));
    timer = setInterval(run, 60000);
    timer.unref();
    setTimeout(run, 10000).unref();
    const runSocial = () => { if (busy) return; busy = true; social().catch(e => log.error('[push] notices failed:', e.message)).finally(() => { busy = false; }); };
    fast = setInterval(runSocial, 5000);
    fast.unref();
  }
  function stop() { if (timer) clearInterval(timer); if (fast) clearInterval(fast); timer = fast = null; }

  // 7.3: one notification to one player's devices (a friend's challenge). build(lang) -> {title, body, url, tag}.
  async function toUser(uid, build) {
    if (!enabled) return 0;
    const rows = (await db.arena(c => c.query('select * from cu.push_for_user($1)', [uid]))).rows;
    let sent = 0;
    for (const r of rows) {
      try { await send({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, JSON.stringify(build(r.lang))); sent++; }
      catch (e) {
        if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.arena(c => c.query('select cu.push_drop($1)', [r.endpoint])).catch(() => {});
        else log.error('[push] send failed:', e && (e.statusCode || e.message));
      }
    }
    return sent;
  }

  return { enabled, publicKey: keys.publicKey || null, tick, social, test, start, stop, message, toUser };
}

module.exports = { createPush, PUSH_TEXTS: TEXTS, seasonAt, seasonStart };
