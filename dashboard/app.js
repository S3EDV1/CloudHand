const $ = (selector) => document.querySelector(selector);
const API_BASE = (window.MOUSECLICK_API_BASE || "").replace(/\/$/, "");

const translations = {
  ar: {
    workspace:"مساحة العمل", overview:"نظرة عامة", workspaces:"بيئات العمل", githubAccounts:"حسابات GitHub", manage:"الإدارة", activity:"النشاط", soon:"قريبًا", settings:"الإعدادات", needHelp:"محتاج مساعدة؟", helpText:"اعرف إزاي تربط مساحة العمل بالذكاء الاصطناعي.", viewDocs:"عرض توثيق المشروع", personalWorkspace:"مساحة العمل الشخصية", language:"اللغة", cloudControlCenter:"مركز التحكم السحابي", welcomeTitle:"مساحة عملك، تحت سيطرتك.", welcomeSubtitle:"إدارة حسابات GitHub وبيئات العمل السحابية من مكان واحد.", connectGithub:"ربط GitHub", newWorkspace:"بيئة عمل جديدة", previewMode:"وضع المعاينة", previewCopy:"دي بيانات تجريبية. اربط الباك إند لإدارة حساباتك وموارد GitHub الحقيقية.", connectedAccounts:"الحسابات المرتبطة", githubIdentities:"حسابات GitHub متصلة", totalWorkspaces:"إجمالي البيئات", acrossAccounts:"على كل حساباتك", runningNow:"تعمل الآن", readyToUse:"جاهزة للاستخدام", stopped:"متوقفة", notUsingCompute:"مش بتستهلك موارد حاليًا", yourWorkspaces:"بيئات العمل", workspacesDescription:"إدارة بيئات التطوير السحابية.", viewAll:"عرض الكل", workspaceName:"بيئة العمل", repository:"المستودع", status:"الحالة", lastActive:"آخر نشاط", actions:"إجراءات", noWorkspaces:"لسه مفيش بيئات عمل", createFirstWorkspace:"أنشئ أول Codespace عشان تبدأ.", createWorkspace:"إنشاء بيئة عمل", accountsDescription:"اختار حساب GitHub اللي تستخدمه.", addAnotherAccount:"إضافة حساب تاني", quickTip:"نصيحة سريعة", saveCompute:"وفّر وقت الاستخدام.", saveComputeText:"أوقف بيئة العمل لما تخلص. استهلاك Codespaces بيتحسب من الحصة المتاحة لحساب GitHub.", learnMore:"اعرف أكتر عن فوترة Codespaces", gettingStarted:"ابدأ من هنا", gettingStartedText:"خطوات بسيطة لتجهيز بيئة العمل السحابية.", stepConnectTitle:"اربط GitHub", stepConnectText:"اربط الحساب اللي فيه مستودعاتك.", stepCreateTitle:"أنشئ بيئة عمل", stepCreateText:"اختار مستودع وأنشئ Codespace.", stepConnectAiTitle:"اربط مساعد الذكاء الاصطناعي", stepConnectAiText:"استخدم MouseClick مع برنامج بيدعم MCP.", footerNote:"كمبيوتر سحابي لمساعدك الذكي. وإنت المتحكم.", newEnvironment:"بيئة جديدة", modalDescription:"اختار حساب GitHub والمستودع لإنشاء Codespace جديد.", githubAccount:"حساب GitHub", selectRepository:"اختار مستودع", branch:"الفرع", displayName:"اسم البيئة (اختياري)", idleTimeout:"مدة الخمول", billingNote:"استهلاك Codespaces بيتحسب على حساب GitHub اللي أنشأ البيئة، حسب الحصة المتاحة.", cancel:"إلغاء", createCodespace:"إنشاء Codespace", running:"تعمل", starting:"بتبدأ", stoppedStatus:"متوقفة", unknown:"غير معروف", start:"تشغيل", stop:"إيقاف", primary:"أساسي", linked:"مرتبط", previewOnly:"الإجراء ده تجريبي في المعاينة، ومش بيغير أي حاجة على GitHub.", backendMissing:"الباك إند مش متوصل بالمعاينة دي لسه.", loginRequired:"سجّل دخول بحساب GitHub عشان تعرض بياناتك الحقيقية.", loading:"تحميل...", chooseRepo:"اختار مستودع الأول.", createSuccess:"تم إرسال طلب إنشاء Codespace.", actionSuccess:"تم تنفيذ الإجراء.", actionFailed:"الإجراء فشل. حاول تاني.", noRepositories:"مفيش مستودعات متاحة للحساب ده.", loadingRepos:"تحميل المستودعات...", selectAccount:"اختار حساب", createFailed:"مش قادر أنشئ Codespace دلوقتي.", soonMessage:"القسم ده لسه تحت التطوير.", accountAdded:"ربط الحساب متاح بعد توصيل الباك إند.", theme:"تغيير المظهر", noRecent:"مفيش بيانات لعرضها", demoAccount:"حساب تجريبي", signIn:"تسجيل الدخول بـ GitHub"
  },
  en: {
    workspace:"WORKSPACE", overview:"Overview", workspaces:"Workspaces", githubAccounts:"GitHub accounts", manage:"MANAGE", activity:"Activity", soon:"Soon", settings:"Settings", needHelp:"Need a hand?", helpText:"Learn how to connect your AI workspace.", viewDocs:"View project docs", personalWorkspace:"Personal workspace", language:"Language", cloudControlCenter:"CLOUD CONTROL CENTER", welcomeTitle:"Your workspace, under control.", welcomeSubtitle:"Manage your GitHub accounts and cloud workspaces from one place.", connectGithub:"Connect GitHub", newWorkspace:"New workspace", previewMode:"Preview mode", previewCopy:"You're viewing sample data. Connect the backend to manage live GitHub resources.", connectedAccounts:"Connected accounts", githubIdentities:"GitHub identities linked", totalWorkspaces:"Total workspaces", acrossAccounts:"Across your accounts", runningNow:"Running now", readyToUse:"Ready to use", stopped:"Stopped", notUsingCompute:"Not using compute right now", yourWorkspaces:"Your workspaces", workspacesDescription:"Manage your cloud development environments.", viewAll:"View all", workspaceName:"WORKSPACE", repository:"REPOSITORY", status:"STATUS", lastActive:"LAST ACTIVE", actions:"Actions", noWorkspaces:"No workspaces yet", createFirstWorkspace:"Create your first Codespace to get started.", createWorkspace:"Create workspace", accountsDescription:"Choose which identity to use.", addAnotherAccount:"Add another account", quickTip:"QUICK TIP", saveCompute:"Save your compute time.", saveComputeText:"Stop workspaces when you're done. Codespaces usage depends on your GitHub account's included quota.", learnMore:"Learn about Codespaces billing", gettingStarted:"Getting started", gettingStartedText:"A few steps to get your cloud workspace ready.", stepConnectTitle:"Connect GitHub", stepConnectText:"Link the account that owns your repositories.", stepCreateTitle:"Create a workspace", stepCreateText:"Choose a repository and create a Codespace.", stepConnectAiTitle:"Connect your AI", stepConnectAiText:"Use MouseClick with an MCP-compatible AI client.", footerNote:"Your AI's cloud computer. You stay in control.", newEnvironment:"NEW ENVIRONMENT", modalDescription:"Choose a GitHub account and repository for your new Codespace.", githubAccount:"GitHub account", selectRepository:"Select a repository", branch:"Branch", displayName:"Workspace name (optional)", idleTimeout:"Idle timeout", billingNote:"Codespaces usage is charged to the GitHub account that creates it, within its included quota.", cancel:"Cancel", createCodespace:"Create Codespace", running:"Running", starting:"Starting", stoppedStatus:"Stopped", unknown:"Unknown", start:"Start", stop:"Stop", primary:"Primary", linked:"Linked", previewOnly:"This action is simulated in preview and won't change anything on GitHub.", backendMissing:"The backend isn't connected to this preview yet.", loginRequired:"Sign in with GitHub to load your real data.", loading:"Loading...", chooseRepo:"Choose a repository first.", createSuccess:"Codespace creation request submitted.", actionSuccess:"Action completed.", actionFailed:"Action failed. Please try again.", noRepositories:"No repositories are available for this account.", loadingRepos:"Loading repositories...", selectAccount:"Select an account", createFailed:"Couldn't create a Codespace right now.", soonMessage:"This section is still in development.", accountAdded:"Account linking will be available when the backend is connected.", theme:"Toggle theme", noRecent:"Nothing to show yet", demoAccount:"Demo account", signIn:"Sign in with GitHub"
  },
  zh: {
    workspace:"工作区", overview:"总览", workspaces:"工作区列表", githubAccounts:"GitHub 账户", manage:"管理", activity:"活动", soon:"即将推出", settings:"设置", needHelp:"需要帮助？", helpText:"了解如何连接 AI 工作区。", viewDocs:"查看项目文档", personalWorkspace:"个人工作区", language:"语言", cloudControlCenter:"云端控制中心", welcomeTitle:"掌控你的工作区。", welcomeSubtitle:"在一个地方管理 GitHub 账户和云端工作区。", connectGithub:"连接 GitHub", newWorkspace:"新建工作区", previewMode:"预览模式", previewCopy:"当前显示的是示例数据。连接后端即可管理真实的 GitHub 资源。", connectedAccounts:"已连接账户", githubIdentities:"已关联的 GitHub 身份", totalWorkspaces:"工作区总数", acrossAccounts:"所有账户", runningNow:"正在运行", readyToUse:"可立即使用", stopped:"已停止", notUsingCompute:"当前未使用计算资源", yourWorkspaces:"你的工作区", workspacesDescription:"管理云端开发环境。", viewAll:"查看全部", workspaceName:"工作区", repository:"代码仓库", status:"状态", lastActive:"最近活动", actions:"操作", noWorkspaces:"暂无工作区", createFirstWorkspace:"创建第一个 Codespace 以开始使用。", createWorkspace:"创建工作区", accountsDescription:"选择要使用的身份。", addAnotherAccount:"添加其他账户", quickTip:"小提示", saveCompute:"节省计算时间。", saveComputeText:"完成后请停止工作区。Codespaces 用量取决于 GitHub 账户的免费额度。", learnMore:"了解 Codespaces 计费", gettingStarted:"开始使用", gettingStartedText:"几个步骤即可准备好云端工作区。", stepConnectTitle:"连接 GitHub", stepConnectText:"关联拥有代码仓库的账户。", stepCreateTitle:"创建工作区", stepCreateText:"选择仓库并创建 Codespace。", stepConnectAiTitle:"连接 AI", stepConnectAiText:"将 MouseClick 与支持 MCP 的 AI 客户端配合使用。", footerNote:"AI 的云端电脑，由你掌控。", newEnvironment:"新环境", modalDescription:"选择 GitHub 账户和代码仓库以创建 Codespace。", githubAccount:"GitHub 账户", selectRepository:"选择代码仓库", branch:"分支", displayName:"工作区名称（可选）", idleTimeout:"空闲超时", billingNote:"Codespaces 用量计入创建该环境的 GitHub 账户额度。", cancel:"取消", createCodespace:"创建 Codespace", running:"运行中", starting:"启动中", stoppedStatus:"已停止", unknown:"未知", start:"启动", stop:"停止", primary:"主要", linked:"已连接", previewOnly:"此操作仅在预览中模拟，不会更改 GitHub 上的内容。", backendMissing:"此预览尚未连接后端。", loginRequired:"请使用 GitHub 登录以加载真实数据。", loading:"加载中...", chooseRepo:"请先选择代码仓库。", createSuccess:"已提交 Codespace 创建请求。", actionSuccess:"操作已完成。", actionFailed:"操作失败，请重试。", noRepositories:"此账户没有可用的代码仓库。", loadingRepos:"正在加载代码仓库...", selectAccount:"选择账户", createFailed:"暂时无法创建 Codespace。", soonMessage:"此部分仍在开发中。", accountAdded:"连接后端后即可关联账户。", theme:"切换主题", noRecent:"暂无内容", demoAccount:"演示账户", signIn:"使用 GitHub 登录"
  },
  nl: {
    workspace:"WERKRUIMTE", overview:"Overzicht", workspaces:"Werkruimtes", githubAccounts:"GitHub-accounts", manage:"BEHEREN", activity:"Activiteit", soon:"Binnenkort", settings:"Instellingen", needHelp:"Hulp nodig?", helpText:"Lees hoe je je AI-werkruimte koppelt.", viewDocs:"Projectdocumentatie", personalWorkspace:"Persoonlijke werkruimte", language:"Taal", cloudControlCenter:"CLOUDCONTROLECENTRUM", welcomeTitle:"Jij hebt de controle over je werkruimte.", welcomeSubtitle:"Beheer GitHub-accounts en cloudwerkruimtes op één plek.", connectGithub:"GitHub koppelen", newWorkspace:"Nieuwe werkruimte", previewMode:"Voorbeeldmodus", previewCopy:"Je bekijkt voorbeeldgegevens. Koppel de backend om echte GitHub-bronnen te beheren.", connectedAccounts:"Gekoppelde accounts", githubIdentities:"Gekoppelde GitHub-identiteiten", totalWorkspaces:"Totaal werkruimtes", acrossAccounts:"Over al je accounts", runningNow:"Nu actief", readyToUse:"Klaar voor gebruik", stopped:"Gestopt", notUsingCompute:"Gebruikt nu geen rekenkracht", yourWorkspaces:"Je werkruimtes", workspacesDescription:"Beheer je cloudontwikkelomgevingen.", viewAll:"Alles bekijken", workspaceName:"WERKRUIMTE", repository:"REPOSITORY", status:"STATUS", lastActive:"LAATSTE ACTIVITEIT", actions:"Acties", noWorkspaces:"Nog geen werkruimtes", createFirstWorkspace:"Maak je eerste Codespace om te beginnen.", createWorkspace:"Werkruimte maken", accountsDescription:"Kies welke identiteit je wilt gebruiken.", addAnotherAccount:"Nog een account toevoegen", quickTip:"SNELLE TIP", saveCompute:"Bespaar rekentijd.", saveComputeText:"Stop werkruimtes wanneer je klaar bent. Codespaces-gebruik hangt af van je inbegrepen GitHub-tegoed.", learnMore:"Meer over Codespaces-facturering", gettingStarted:"Aan de slag", gettingStartedText:"Een paar stappen om je cloudwerkruimte klaar te maken.", stepConnectTitle:"GitHub koppelen", stepConnectText:"Koppel het account met je repositories.", stepCreateTitle:"Werkruimte maken", stepCreateText:"Kies een repository en maak een Codespace.", stepConnectAiTitle:"Je AI koppelen", stepConnectAiText:"Gebruik MouseClick met een MCP-compatibele AI-client.", footerNote:"De cloudcomputer van je AI. Jij houdt de controle.", newEnvironment:"NIEUWE OMGEVING", modalDescription:"Kies een GitHub-account en repository voor je nieuwe Codespace.", githubAccount:"GitHub-account", selectRepository:"Kies een repository", branch:"Branch", displayName:"Naam werkruimte (optioneel)", idleTimeout:"Inactieve time-out", billingNote:"Codespaces-gebruik wordt afgeschreven van het GitHub-account dat de omgeving maakt.", cancel:"Annuleren", createCodespace:"Codespace maken", running:"Actief", starting:"Wordt gestart", stoppedStatus:"Gestopt", unknown:"Onbekend", start:"Starten", stop:"Stoppen", primary:"Primair", linked:"Gekoppeld", previewOnly:"Deze actie is gesimuleerd en wijzigt niets op GitHub.", backendMissing:"De backend is nog niet verbonden met deze preview.", loginRequired:"Meld je aan met GitHub om je echte gegevens te laden.", loading:"Laden...", chooseRepo:"Kies eerst een repository.", createSuccess:"Aanvraag voor Codespace is verzonden.", actionSuccess:"Actie voltooid.", actionFailed:"Actie mislukt. Probeer het opnieuw.", noRepositories:"Geen repositories beschikbaar voor dit account.", loadingRepos:"Repositories laden...", selectAccount:"Kies een account", createFailed:"Codespace kan nu niet worden gemaakt.", soonMessage:"Dit onderdeel is nog in ontwikkeling.", accountAdded:"Accounts koppelen werkt zodra de backend is verbonden.", theme:"Thema wijzigen", noRecent:"Nog niets om te tonen", demoAccount:"Demo-account", signIn:"Aanmelden met GitHub"
  },
  ja: {
    workspace:"ワークスペース", overview:"概要", workspaces:"ワークスペース", githubAccounts:"GitHub アカウント", manage:"管理", activity:"アクティビティ", soon:"近日公開", settings:"設定", needHelp:"お困りですか？", helpText:"AI ワークスペースの接続方法を確認できます。", viewDocs:"プロジェクトのドキュメント", personalWorkspace:"個人ワークスペース", language:"言語", cloudControlCenter:"クラウドコントロールセンター", welcomeTitle:"ワークスペースを自在に管理。", welcomeSubtitle:"GitHub アカウントとクラウド環境を一か所で管理できます。", connectGithub:"GitHub を接続", newWorkspace:"新しい環境", previewMode:"プレビューモード", previewCopy:"サンプルデータを表示しています。実際の GitHub リソースを管理するにはバックエンドを接続してください。", connectedAccounts:"接続済みアカウント", githubIdentities:"リンク済み GitHub ID", totalWorkspaces:"環境の合計", acrossAccounts:"すべてのアカウント", runningNow:"実行中", readyToUse:"利用可能", stopped:"停止中", notUsingCompute:"現在コンピューティングを使用していません", yourWorkspaces:"ワークスペース一覧", workspacesDescription:"クラウド開発環境を管理します。", viewAll:"すべて表示", workspaceName:"ワークスペース", repository:"リポジトリ", status:"状態", lastActive:"最終利用", actions:"操作", noWorkspaces:"ワークスペースはありません", createFirstWorkspace:"最初の Codespace を作成しましょう。", createWorkspace:"環境を作成", accountsDescription:"使用する ID を選択します。", addAnotherAccount:"別のアカウントを追加", quickTip:"ヒント", saveCompute:"利用時間を節約しましょう。", saveComputeText:"作業が終わったら環境を停止してください。Codespaces の利用量は GitHub アカウントの無料枠に応じます。", learnMore:"Codespaces の料金について", gettingStarted:"はじめに", gettingStartedText:"クラウド環境を準備するための簡単な手順です。", stepConnectTitle:"GitHub を接続", stepConnectText:"リポジトリを所有するアカウントをリンクします。", stepCreateTitle:"環境を作成", stepCreateText:"リポジトリを選択して Codespace を作成します。", stepConnectAiTitle:"AI を接続", stepConnectAiText:"MCP 対応 AI クライアントで MouseClick を使用します。", footerNote:"AI のクラウドコンピューター。操作するのはあなたです。", newEnvironment:"新しい環境", modalDescription:"GitHub アカウントとリポジトリを選択して Codespace を作成します。", githubAccount:"GitHub アカウント", selectRepository:"リポジトリを選択", branch:"ブランチ", displayName:"環境名（任意）", idleTimeout:"アイドルタイムアウト", billingNote:"Codespaces の使用量は作成した GitHub アカウントの利用枠に計上されます。", cancel:"キャンセル", createCodespace:"Codespace を作成", running:"実行中", starting:"起動中", stoppedStatus:"停止中", unknown:"不明", start:"開始", stop:"停止", primary:"メイン", linked:"接続済み", previewOnly:"この操作はプレビュー内のシミュレーションで、GitHub は変更されません。", backendMissing:"このプレビューにはまだバックエンドが接続されていません。", loginRequired:"実際のデータを読み込むには GitHub にサインインしてください。", loading:"読み込み中...", chooseRepo:"先にリポジトリを選択してください。", createSuccess:"Codespace の作成リクエストを送信しました。", actionSuccess:"操作が完了しました。", actionFailed:"操作に失敗しました。もう一度お試しください。", noRepositories:"このアカウントで利用できるリポジトリはありません。", loadingRepos:"リポジトリを読み込み中...", selectAccount:"アカウントを選択", createFailed:"現在 Codespace を作成できません。", soonMessage:"このセクションは開発中です。", accountAdded:"バックエンド接続後にアカウントをリンクできます。", theme:"テーマを切り替え", noRecent:"表示する項目はありません", demoAccount:"デモアカウント", signIn:"GitHub でサインイン"
  }
};

const managementTranslations = {
  ar: {
    activityTitle:"آخر النشاطات", activityDescription:"سجل عمليات مساحة العمل وإجراءات الأمان.", activityEmpty:"مفيش نشاط مسجل لحد دلوقتي.",
    settingsSessionsTitle:"الجلسات النشطة", settingsSessionsDescription:"راجع الجلسات المسجل دخولها وسجّل خروج الجلسات التانية.", sessionsEmpty:"مفيش جلسات نشطة.",
    revokeOtherSessions:"تسجيل خروج باقي الجلسات", revokeSession:"إنهاء الجلسة", revokeSessionConfirm:"تأكيد إنهاء الجلسة دي؟", revokeSessionSuccess:"تم إنهاء الجلسة.", revokeSessionFailed:"تعذر إنهاء الجلسة.", currentSession:"الجلسة الحالية", otherSession:"جلسة تانية", sessionCreated:"بدأت", sessionExpires:"تنتهي",
    revokeConfirm:"تأكيد تسجيل الخروج من باقي الجلسات؟", revokeSuccess:"تم تسجيل الخروج من الجلسات التانية.", revokeFailed:"تعذر تسجيل الخروج من الجلسات التانية.",
    activityActionCreate:"إنشاء Codespace", activityActionStart:"تشغيل Codespace", activityActionStop:"إيقاف Codespace", activityActionDelete:"حذف Codespace", activityActionUnlink:"فصل حساب GitHub"
  },
  en: {
    activityTitle:"Recent activity", activityDescription:"Workspace operations and security events for your account.", activityEmpty:"No activity has been recorded yet.",
    settingsSessionsTitle:"Active sessions", settingsSessionsDescription:"Review signed-in sessions and revoke the others.", sessionsEmpty:"No active sessions found.",
    revokeOtherSessions:"Sign out other sessions", revokeSession:"Revoke session", revokeSessionConfirm:"Revoke this session?", revokeSessionSuccess:"Session revoked.", revokeSessionFailed:"Could not revoke the session.", currentSession:"Current session", otherSession:"Other session", sessionCreated:"Started", sessionExpires:"Expires",
    revokeConfirm:"Sign out of all other sessions?", revokeSuccess:"Other sessions were signed out.", revokeFailed:"Couldn't sign out other sessions.",
    activityActionCreate:"Created a Codespace", activityActionStart:"Started a Codespace", activityActionStop:"Stopped a Codespace", activityActionDelete:"Deleted a Codespace", activityActionUnlink:"Unlinked a GitHub account"
  },
  zh: {
    activityTitle:"最近活动", activityDescription:"此账户的工作区操作和安全事件。", activityEmpty:"暂时没有活动记录。",
    settingsSessionsTitle:"活动会话", settingsSessionsDescription:"查看已登录的会话并撤销其他会话。", sessionsEmpty:"没有活动会话。",
    revokeOtherSessions:"退出其他会话", revokeSession:"撤销会话", revokeSessionConfirm:"确定撤销此会话吗？", revokeSessionSuccess:"会话已撤销。", revokeSessionFailed:"无法撤销此会话。", currentSession:"当前会话", otherSession:"其他会话", sessionCreated:"开始时间", sessionExpires:"过期时间",
    revokeConfirm:"确定退出所有其他会话吗？", revokeSuccess:"已退出其他会话。", revokeFailed:"无法退出其他会话。",
    activityActionCreate:"创建了 Codespace", activityActionStart:"启动了 Codespace", activityActionStop:"停止了 Codespace", activityActionDelete:"删除了 Codespace", activityActionUnlink:"取消关联 GitHub 账户"
  },
  nl: {
    activityTitle:"Recente activiteit", activityDescription:"Werkruimteacties en beveiligingsgebeurtenissen voor je account.", activityEmpty:"Er is nog geen activiteit geregistreerd.",
    settingsSessionsTitle:"Actieve sessies", settingsSessionsDescription:"Bekijk aangemelde sessies en trek de andere in.", sessionsEmpty:"Geen actieve sessies gevonden.",
    revokeOtherSessions:"Andere sessies afmelden", revokeSession:"Sessie intrekken", revokeSessionConfirm:"Deze sessie intrekken?", revokeSessionSuccess:"Sessie ingetrokken.", revokeSessionFailed:"Sessie kon niet worden ingetrokken.", currentSession:"Huidige sessie", otherSession:"Andere sessie", sessionCreated:"Gestart", sessionExpires:"Verloopt",
    revokeConfirm:"Alle andere sessies afmelden?", revokeSuccess:"Andere sessies zijn afgemeld.", revokeFailed:"Andere sessies konden niet worden afgemeld.",
    activityActionCreate:"Codespace aangemaakt", activityActionStart:"Codespace gestart", activityActionStop:"Codespace gestopt", activityActionDelete:"Codespace verwijderd", activityActionUnlink:"GitHub-account ontkoppeld"
  },
  ja: {
    activityTitle:"最近のアクティビティ", activityDescription:"アカウントのワークスペース操作とセキュリティイベント。", activityEmpty:"まだアクティビティはありません。",
    settingsSessionsTitle:"アクティブなセッション", settingsSessionsDescription:"ログイン中のセッションを確認し、他のセッションを取り消します。", sessionsEmpty:"アクティブなセッションはありません。",
    revokeOtherSessions:"他のセッションからログアウト", revokeSession:"セッションを取り消す", revokeSessionConfirm:"このセッションを取り消しますか？", revokeSessionSuccess:"セッションを取り消しました。", revokeSessionFailed:"セッションを取り消せませんでした。", currentSession:"現在のセッション", otherSession:"他のセッション", sessionCreated:"開始", sessionExpires:"有効期限",
    revokeConfirm:"他のすべてのセッションからログアウトしますか？", revokeSuccess:"他のセッションからログアウトしました。", revokeFailed:"他のセッションからログアウトできませんでした。",
    activityActionCreate:"Codespace を作成", activityActionStart:"Codespace を開始", activityActionStop:"Codespace を停止", activityActionDelete:"Codespace を削除", activityActionUnlink:"GitHub アカウントの連携を解除"
  }
};

const demoAccounts = [
  { id: "demo-primary", login: "demo-builder", avatar_url: null, primary: true },
  { id: "demo-studio", login: "demo-studio", avatar_url: null, primary: false }
];
const demoWorkspaces = [
  { id: "demo-1", name: "mouseclick-dev", repository: { full_name: "demo-builder/mouseclick" }, state: "Available", last_used_at: new Date(Date.now() - 8 * 60 * 1000).toISOString(), accountId: "demo-primary" },
  { id: "demo-2", name: "web-playground", repository: { full_name: "demo-builder/web-playground" }, state: "Shutdown", last_used_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), accountId: "demo-primary" },
  { id: "demo-3", name: "automation-lab", repository: { full_name: "demo-studio/automation-lab" }, state: "Shutdown", last_used_at: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(), accountId: "demo-studio" }
];
const demoRepositories = [
  { id: 1001, full_name: "demo-builder/mouseclick", name: "mouseclick", default_branch: "main" },
  { id: 1002, full_name: "demo-builder/web-playground", name: "web-playground", default_branch: "main" },
  { id: 1003, full_name: "demo-studio/automation-lab", name: "automation-lab", default_branch: "main" }
];

let language = localStorage.getItem("mouseclick-language") || "ar";
let mode = "loading";
let authRequired = false;
let currentUserId = null;
let accounts = [];
let workspaces = [];
let repositories = [];
let activeAccountId = null;
let busyNames = new Set();

function t(key) {
  return managementTranslations[language]?.[key] ||
    translations[language]?.[key] ||
    managementTranslations.en[key] ||
    translations.en[key] ||
    key;
}
function applyLanguage() {
  document.documentElement.lang = language;
  document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.getAttribute("data-i18n");
    if (key && (translations[language]?.[key] || managementTranslations[language]?.[key])) node.textContent = t(key);
  });
  const select = $("#language-select");
  if (select) select.value = language;
  document.title = "MouseClick | " + t("overview");
  render();
}
function showToast(message, isError = false) {
  const toast = document.createElement("div");
  toast.className = "toast" + (isError ? " error" : "");
  toast.textContent = message;
  $("#toast-region").append(toast);
  window.setTimeout(() => toast.remove(), 3400);
}
function syncDashboardWebMcp(modeOverride = mode) {
  window.MouseClickWebMCP?.sync({
    mode: modeOverride,
    userId: currentUserId,
    accounts,
    workspaces,
    validateSession: async (expectedUserId) => {
      try {
        const current = await api("/api/me");
        const expectedAccountIds = accounts.map((account) => String(account.id)).sort();
        const currentAccountIds = Array.isArray(current?.githubAccounts)
          ? current.githubAccounts.map((account) => String(account.id)).sort()
          : [];
        return typeof expectedUserId === "string" &&
          current?.userId === expectedUserId &&
          JSON.stringify(currentAccountIds) === JSON.stringify(expectedAccountIds);
      } catch {
        return false;
      }
    },
  });
}
async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(API_BASE + path, { ...options, headers, credentials: "include" });
  const type = response.headers.get("Content-Type") || "";
  const payload = type.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    const error = new Error(payload?.error || ("HTTP " + response.status));
    error.status = response.status;
    throw error;
  }
  return payload;
}
function isRunning(state) {
  return ["available", "running"].includes(String(state || "").toLowerCase());
}
function isStarting(state) {
  return ["starting", "queued", "created"].includes(String(state || "").toLowerCase());
}
function statusLabel(state) {
  if (isRunning(state)) return t("running");
  if (isStarting(state)) return t("starting");
  if (["shutdown", "stopped"].includes(String(state || "").toLowerCase())) return t("stoppedStatus");
  return t("unknown");
}
function statusClass(state) {
  if (isRunning(state)) return "status-running";
  if (isStarting(state)) return "status-starting";
  if (["shutdown", "stopped"].includes(String(state || "").toLowerCase())) return "status-stopped";
  return "status-unknown";
}
function timeAgo(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  try { return new Intl.RelativeTimeFormat(language, { numeric: "auto" }).format(Math.round(seconds / (Math.abs(seconds) < 3600 ? 60 : Math.abs(seconds) < 86400 ? 3600 : 86400)), Math.abs(seconds) < 3600 ? "minute" : Math.abs(seconds) < 86400 ? "hour" : "day"); }
  catch { return date.toLocaleDateString(); }
}
function makeCell(text, className = "", label = "") {
  const cell = document.createElement("td");
  if (className) cell.className = className;
  if (label) cell.dataset.label = label;
  cell.textContent = text || "—";
  return cell;
}
function renderWorkspaces() {
  const tbody = $("#workspace-rows");
  tbody.replaceChildren();
  const list = workspaces.slice(0, 5);
  $("#empty-workspaces").classList.toggle("hidden", list.length > 0);
  $(".workspace-table").classList.toggle("hidden", list.length === 0);
  list.forEach((workspace) => {
    const row = document.createElement("tr");
    const nameCell = document.createElement("td");
    const nameWrap = document.createElement("div");
    nameWrap.className = "workspace-name";
    const symbol = document.createElement("span");
    symbol.className = "workspace-symbol";
    symbol.textContent = "▣";
    const name = document.createElement("span");
    name.textContent = workspace.name || "Codespace";
    nameWrap.append(symbol, name);
    nameCell.dataset.label = t("workspaceName");
    nameCell.append(nameWrap);
    row.append(nameCell);
    row.append(makeCell(workspace.repository?.full_name || workspace.repository_name || "—", "repo-name", t("repository")));
    const statusCell = document.createElement("td");
    const status = document.createElement("span");
    status.className = "status-pill " + statusClass(workspace.state);
    status.textContent = statusLabel(workspace.state);
    statusCell.dataset.label = t("status");
    statusCell.append(status);
    row.append(statusCell);
    row.append(makeCell(timeAgo(workspace.last_used_at || workspace.updated_at)));
    const actionCell = document.createElement("td");
    const action = document.createElement("button");
    action.type = "button";
    action.className = "row-action";
    action.dataset.workspace = workspace.name || "";
    action.dataset.account = workspace.accountId || activeAccountId || "";
    action.dataset.action = isRunning(workspace.state) ? "stop" : "start";
    action.textContent = busyNames.has(workspace.name) ? t("loading") : isRunning(workspace.state) ? t("stop") : t("start");
    action.disabled = busyNames.has(workspace.name) || isStarting(workspace.state);
    actionCell.dataset.label = t("actions");
    actionCell.append(action);
    row.append(actionCell);
    tbody.append(row);
  });
}
function renderAccounts() {
  const list = $("#account-list");
  list.replaceChildren();
  accounts.forEach((account, index) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "account-item";
    item.setAttribute("aria-pressed", String(account.id === activeAccountId));
    const avatar = document.createElement("span");
    avatar.className = "account-avatar" + (index % 2 ? " alt" : "");
    avatar.textContent = (account.login || "?").slice(0, 1).toUpperCase();
    const copy = document.createElement("span");
    copy.className = "account-copy";
    const login = document.createElement("strong");
    login.textContent = "@" + (account.login || "github-user");
    const sub = document.createElement("small");
    sub.textContent = account.primary ? t("primary") : t("linked");
    copy.append(login, sub);
    item.append(avatar, copy);
    if (account.id === activeAccountId) {
      const selected = document.createElement("span");
      selected.className = "account-selected";
      selected.setAttribute("aria-label", t("primary"));
      item.append(selected);
    }
    item.addEventListener("click", () => {
      activeAccountId = account.id;
      renderAccounts();
      if (mode === "live") loadWorkspacesForAccounts();
    });
    list.append(item);
  });
  $("#footer-account-label").textContent = accounts.find((account) => account.id === activeAccountId)?.login || t("demoAccount");
}
function renderStats() {
  $("#stat-accounts").textContent = String(accounts.length);
  $("#stat-workspaces").textContent = String(workspaces.length);
  $("#stat-running").textContent = String(workspaces.filter((workspace) => isRunning(workspace.state)).length);
  $("#stat-stopped").textContent = String(workspaces.filter((workspace) => !isRunning(workspace.state) && !isStarting(workspace.state)).length);
  $("#nav-workspace-count").textContent = String(workspaces.length);
  $("#step-account").textContent = accounts.length ? "✓" : "○";
  $("#step-workspace").textContent = workspaces.length ? "✓" : "○";
}
function render() {
  if (!$("#workspace-rows")) return;
  renderWorkspaces();
  renderAccounts();
  renderStats();
  $("#preview-notice").classList.toggle("hidden", mode === "live");
  if (mode === "auth") {
    $("#preview-notice").classList.remove("hidden");
    $("#preview-notice").querySelector("strong").textContent = t("signIn");
    $("#preview-notice").querySelector(".notice-copy").textContent = t("loginRequired");
  } else if (mode === "demo") {
    $("#preview-notice").querySelector("strong").textContent = t("previewMode");
    $("#preview-notice").querySelector(".notice-copy").textContent = t("previewCopy");
  }
}
async function loadWorkspacesForAccounts() {
  if (mode !== "live") {
    syncDashboardWebMcp();
    return;
  }
  syncDashboardWebMcp("loading");
  workspaces = [];
  render();
  if (!activeAccountId) {
    syncDashboardWebMcp();
    return;
  }
  try {
    const data = await api("/api/github/accounts/" + encodeURIComponent(activeAccountId) + "/codespaces?page=1");
    workspaces = (data?.codespaces || []).map((item) => ({ ...item, accountId: activeAccountId }));
    render();
    syncDashboardWebMcp();
  } catch (error) {
    showToast(error.message || t("actionFailed"), true);
    syncDashboardWebMcp("loading");
  }
}
async function loadDashboard() {
  try {
    const me = await api("/api/me");
    if (!me || typeof me.userId !== "string" || !Array.isArray(me.githubAccounts)) throw new Error("Invalid account response");
    mode = "live";
    authRequired = false;
    currentUserId = me.userId;
    accounts = me.githubAccounts;
    activeAccountId = accounts[0]?.id || null;
    await loadWorkspacesForAccounts();
    applyLanguage();
  } catch (error) {
    if (error.status === 401) {
      mode = "auth";
      authRequired = true;
      currentUserId = null;
      accounts = [];
      workspaces = [];
      render();
      syncDashboardWebMcp();
      return;
    }
    mode = "demo";
    authRequired = false;
    currentUserId = null;
    accounts = demoAccounts.map((item) => ({ ...item }));
    workspaces = demoWorkspaces.map((item) => ({ ...item }));
    activeAccountId = accounts[0].id;
    render();
    syncDashboardWebMcp();
  }
}
function openCreateModal() {
  if (mode === "auth") {
    window.location.assign(API_BASE + "/auth/github/start");
    return;
  }
  $("#create-modal").classList.remove("hidden");
  const accountSelect = $("#account-select");
  accountSelect.replaceChildren();
  accounts.forEach((account) => {
    const option = document.createElement("option");
    option.value = account.id;
    option.textContent = "@" + account.login;
    accountSelect.append(option);
  });
  if (activeAccountId) accountSelect.value = activeAccountId;
  loadRepositories();
  $("#branch-input").value = "main";
  $("#display-name").value = "";
  $("#submit-create").disabled = false;
}
function closeCreateModal() {
  $("#create-modal").classList.add("hidden");
}
async function loadRepositories() {
  const select = $("#repository-select");
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = t("loadingRepos");
  select.append(placeholder);
  const accountId = $("#account-select").value;
  try {
    if (mode === "demo") {
      repositories = demoRepositories.filter((repo) => repo.full_name.startsWith(accounts.find((a) => a.id === accountId)?.login + "/"));
    } else {
      const data = await api("/api/github/accounts/" + encodeURIComponent(accountId) + "/repositories");
      repositories = data?.repositories || [];
    }
    select.replaceChildren();
    if (!repositories.length) {
      const empty = document.createElement("option");
      empty.value = "";
      empty.textContent = t("noRepositories");
      select.append(empty);
      return;
    }
    const first = document.createElement("option");
    first.value = "";
    first.textContent = t("selectRepository");
    select.append(first);
    repositories.forEach((repo) => {
      const option = document.createElement("option");
      option.value = String(repo.id);
      option.textContent = repo.full_name || repo.name || String(repo.id);
      select.append(option);
    });
  } catch (error) {
    select.replaceChildren();
    const failed = document.createElement("option");
    failed.value = "";
    failed.textContent = t("noRepositories");
    select.append(failed);
    showToast(error.message || t("actionFailed"), true);
  }
}
async function submitCreate(event) {
  event.preventDefault();
  const accountId = $("#account-select").value;
  const repositoryId = Number($("#repository-select").value);
  const ref = $("#branch-input").value.trim();
  if (!repositoryId) return showToast(t("chooseRepo"), true);
  const payload = {
    repositoryId,
    ref,
    displayName: $("#display-name").value.trim() || undefined,
    idleTimeoutMinutes: Number($("#idle-timeout").value)
  };
  $("#submit-create").disabled = true;
  try {
    if (mode === "demo") {
      const repo = repositories.find((item) => item.id === repositoryId);
      workspaces.unshift({ id: "demo-new-" + Date.now(), name: payload.displayName || repo?.name || "new-workspace", repository: { full_name: repo?.full_name }, state: "Queued", last_used_at: new Date().toISOString(), accountId });
      showToast(t("previewOnly"));
    } else {
      await api("/api/github/accounts/" + encodeURIComponent(accountId) + "/codespaces", { method: "POST", body: JSON.stringify(payload) });
      showToast(t("createSuccess"));
      await loadWorkspacesForAccounts();
    }
    closeCreateModal();
    render();
  } catch (error) {
    showToast(error.message || t("createFailed"), true);
  } finally {
    $("#submit-create").disabled = false;
  }
}
async function handleWorkspaceAction(button) {
  const { workspace, account, action } = button.dataset;
  if (!workspace || !account) return;
  if (mode === "demo") return showToast(t("previewOnly"));
  busyNames.add(workspace);
  renderWorkspaces();
  try {
    await api("/api/github/accounts/" + encodeURIComponent(account) + "/codespaces/" + encodeURIComponent(workspace) + "/" + action, { method: "POST" });
    showToast(t("actionSuccess"));
    await loadWorkspacesForAccounts();
  } catch (error) {
    showToast(error.message || t("actionFailed"), true);
  } finally {
    busyNames.delete(workspace);
    render();
  }
}
function connectAccount() {
  if (mode === "demo") return showToast(t("backendMissing"));
  const suffix = authRequired ? "" : "?mode=link";
  window.location.assign(API_BASE + "/auth/github/start" + suffix);
}
function formatLocalDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(language);
}
function activityLabel(action) {
  const labels = {
    "codespace.create": "activityActionCreate",
    "codespace.start": "activityActionStart",
    "codespace.stop": "activityActionStop",
    "codespace.delete": "activityActionDelete",
    "github_account.unlink": "activityActionUnlink"
  };
  return labels[action] ? t(labels[action]) : action;
}
function renderActivity(events) {
  const list = $("#activity-list");
  const empty = $("#activity-empty");
  list.replaceChildren();
  empty.classList.toggle("hidden", events.length > 0);
  events.forEach((event) => {
    const row = document.createElement("article");
    row.className = "management-row";
    const copy = document.createElement("div");
    copy.className = "management-copy";
    const title = document.createElement("strong");
    title.textContent = activityLabel(event.action);
    const details = document.createElement("small");
    const resource = event.resourceId ? " · " + event.resourceId : "";
    details.textContent = formatLocalDate(Number(event.createdAt) * 1000) + resource;
    copy.append(title, details);
    row.append(copy);
    list.append(row);
  });
}
async function loadActivity() {
  const list = $("#activity-list");
  const empty = $("#activity-empty");
  if (mode !== "live") {
    list.replaceChildren();
    empty.textContent = mode === "auth" ? t("loginRequired") : t("backendMissing");
    empty.classList.remove("hidden");
    return;
  }
  try {
    const data = await api("/api/activity");
    renderActivity(Array.isArray(data?.events) ? data.events : []);
  } catch (error) {
    list.replaceChildren();
    empty.textContent = error.message || t("actionFailed");
    empty.classList.remove("hidden");
  }
}
function renderSessions(sessions) {
  const list = $("#session-list");
  const empty = $("#sessions-empty");
  const revokeButton = $("#revoke-other-sessions");
  list.replaceChildren();
  empty.classList.toggle("hidden", sessions.length > 0);
  sessions.forEach((session) => {
    const row = document.createElement("article");
    row.className = "management-row session-management-row";
    const copy = document.createElement("div");
    copy.className = "management-copy";
    const title = document.createElement("strong");
    title.textContent = session.isCurrent ? t("currentSession") : t("otherSession");
    const details = document.createElement("small");
    details.textContent = t("sessionCreated") + ": " + formatLocalDate(session.createdAt) +
      " · " + t("sessionExpires") + ": " + formatLocalDate(Number(session.expiresAt) * 1000);
    copy.append(title, details);
    row.append(copy);
    if (!session.isCurrent && session.sessionId) {
      const revoke = document.createElement("button");
      revoke.type = "button";
      revoke.className = "button button-secondary session-revoke-button";
      revoke.dataset.sessionId = session.sessionId;
      revoke.textContent = t("revokeSession");
      row.append(revoke);
    }
    list.append(row);
  });
  revokeButton.disabled = mode !== "live" || sessions.filter((session) => !session.isCurrent).length === 0;
}
async function revokeSession(sessionId) {
  if (mode !== "live" || !sessionId || !window.confirm(t("revokeSessionConfirm"))) return;
  try {
    await api("/api/sessions/" + encodeURIComponent(sessionId), { method: "DELETE" });
    showToast(t("revokeSessionSuccess"));
    await loadSessions();
  } catch (error) {
    showToast(error.message || t("revokeSessionFailed"), true);
    await loadSessions();
  }
}
async function loadSessions() {
  const list = $("#session-list");
  const empty = $("#sessions-empty");
  if (mode !== "live") {
    list.replaceChildren();
    empty.textContent = mode === "auth" ? t("loginRequired") : t("backendMissing");
    empty.classList.remove("hidden");
    $("#revoke-other-sessions").disabled = true;
    return;
  }
  try {
    const data = await api("/api/sessions");
    renderSessions(Array.isArray(data?.sessions) ? data.sessions : []);
  } catch (error) {
    list.replaceChildren();
    empty.textContent = error.message || t("actionFailed");
    empty.classList.remove("hidden");
    $("#revoke-other-sessions").disabled = true;
  }
}
async function revokeOtherSessions() {
  if (mode !== "live" || !window.confirm(t("revokeConfirm"))) return;
  const button = $("#revoke-other-sessions");
  button.disabled = true;
  try {
    await api("/api/sessions/revoke-others", { method: "POST" });
    showToast(t("revokeSuccess"));
    await loadSessions();
  } catch (error) {
    showToast(error.message || t("revokeFailed"), true);
    await loadSessions();
  }
}
function activateView(view) {
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  const isManagementView = view === "activity" || view === "settings";
  $("#overview-view").classList.toggle("hidden", isManagementView);
  $("#activity-view").classList.toggle("hidden", view !== "activity");
  $("#settings-view").classList.toggle("hidden", view !== "settings");
  if (view === "workspaces") {
    $("#workspaces-panel").scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (view === "accounts") {
    $("#accounts-panel").scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (view === "activity") {
    void loadActivity();
  } else if (view === "settings") {
    void loadSessions();
  } else {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  $("#breadcrumb-current").textContent = t(view === "accounts" ? "githubAccounts" : view);
}
$("#language-select").addEventListener("change", (event) => {
  language = event.target.value;
  localStorage.setItem("mouseclick-language", language);
  applyLanguage();
});
$("#theme-toggle").addEventListener("click", () => {
  document.body.classList.toggle("dark-theme");
  localStorage.setItem("mouseclick-theme", document.body.classList.contains("dark-theme") ? "dark" : "light");
});
if (localStorage.getItem("mouseclick-theme") === "dark") document.body.classList.add("dark-theme");
$("#create-workspace").addEventListener("click", openCreateModal);
$("#empty-create").addEventListener("click", openCreateModal);
$("#connect-account").addEventListener("click", connectAccount);
$("#add-account-icon").addEventListener("click", connectAccount);
$("#add-account-link").addEventListener("click", connectAccount);
$("#close-modal").addEventListener("click", closeCreateModal);
$("#cancel-create").addEventListener("click", closeCreateModal);
$("#create-modal").addEventListener("click", (event) => { if (event.target === $("#create-modal")) closeCreateModal(); });
$("#create-form").addEventListener("submit", submitCreate);
$("#account-select").addEventListener("change", loadRepositories);
$("#workspace-rows").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (button) handleWorkspaceAction(button);
});
$("#view-all-workspaces").addEventListener("click", () => activateView("workspaces"));
$("#revoke-other-sessions").addEventListener("click", revokeOtherSessions);
$("#session-list").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-session-id]");
  if (button) void revokeSession(button.dataset.sessionId);
});
$("#dismiss-notice").addEventListener("click", () => $("#preview-notice").classList.add("hidden"));
document.querySelectorAll(".nav-item").forEach((item) => item.addEventListener("click", () => {
  activateView(item.dataset.view);
  $("#sidebar").classList.remove("open");
  $("#mobile-menu").setAttribute("aria-expanded", "false");
}));
$("#mobile-menu").addEventListener("click", () => {
  const isOpen = $("#sidebar").classList.toggle("open");
  $("#mobile-menu").setAttribute("aria-expanded", String(isOpen));
});
document.addEventListener("click", (event) => {
  if (!$("#sidebar").classList.contains("open")) return;
  if (event.target.closest("#sidebar") || event.target.closest("#mobile-menu")) return;
  $("#sidebar").classList.remove("open");
  $("#mobile-menu").setAttribute("aria-expanded", "false");
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeCreateModal();
    $("#sidebar").classList.remove("open");
    $("#mobile-menu").setAttribute("aria-expanded", "false");
  }
});

applyLanguage();
loadDashboard();
