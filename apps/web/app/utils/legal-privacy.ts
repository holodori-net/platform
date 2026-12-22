import type { LegalDocument } from './legal';

/**
 * The privacy policy (P6Privacy, P6PrivacyEn). Every language matches clause by
 * clause: change them all, and the date, together. The Traditional Chinese
 * and English wording is live and approved: change it only with the owner's
 * confirmation (CONTRIBUTING.md, "Privacy policy and terms of service").
 */
export const privacyPolicy: LegalDocument = {
  updated: '2026/12/22',
  texts: {
    'zh-TW': {
      title: '隱私權政策',
      intro:
        '歡迎使用 holodori-net（以下稱「本網站」）。本網站為非官方之 hololive Dreams 資料庫網站。為使您瞭解本網站如何蒐集、利用、保護及刪除您的個人資料，請詳閱下列內容。',
      sections: [
        {
          id: 'scope',
          title: '一、適用範圍',
          blocks: [
            [
              '本政策適用於您使用本網站時所涉及之個人資料蒐集、處理及利用。本網站所連結之其他網站，不適用本政策，請參閱各該網站之隱私權政策。',
            ],
          ],
        },
        {
          id: 'data',
          title: '二、個人資料之蒐集',
          blocks: [
            [
              '您無須登入即可瀏覽本網站之遊戲資料。本網站於您瀏覽網站或使用帳號功能時，蒐集下列資料：',
            ],
            {
              list: [
                [
                  { bold: '瀏覽資料' },
                  '：您瀏覽本網站時之 IP 位址、裝置與瀏覽器資訊及瀏覽紀錄，無論您是否登入。',
                ],
                [
                  { bold: 'Google 帳號資料' },
                  '：您以 Google 帳號登入時，由 Google 提供之帳號識別碼、電子郵件地址及名稱。',
                ],
                [{ bold: '遊戲帳號綁定' }, '：您綁定之遊戲帳號玩家 ID。'],
              ],
            },
          ],
        },
        {
          id: 'use',
          title: '三、個人資料之利用',
          blocks: [
            {
              list: [
                [
                  '瀏覽資料：用於提供網頁內容、維護網站安全及分析網站使用情形。',
                ],
                ['帳號識別碼：用於辨識您的身分及維護帳號安全。'],
                [
                  '電子郵件地址：用於登入、帳號管理、服務相關通知及帳號安全之維護，不對外公開。',
                ],
                [
                  '名稱：用於識別您的帳號，並於本網站之服務功能中顯示；如需向其他使用者顯示，將事先告知您並取得您的同意。',
                ],
                [
                  '遊戲帳號綁定：用於驗證您的遊戲帳號，並提供與該帳號相關之服務功能。',
                ],
              ],
            },
          ],
        },
        {
          id: 'cookies',
          title: '四、Cookie 之使用與流量分析',
          blocks: [
            [
              '本網站使用 Cookie 及瀏覽器儲存空間，以保存顯示設定、維持登入狀態及加速頁面載入。',
            ],
            [
              '本網站使用 Google Analytics 分析網站使用情形，該服務將透過 Cookie 蒐集您瀏覽之頁面、裝置資訊及概略位置。本網站不會將您的電子郵件地址或帳號識別碼提供予該服務。相關說明請參閱\u00a0',
              {
                href: 'https://policies.google.com/technologies/partner-sites',
                text: 'Google 如何使用資料',
              },
              '。',
            ],
          ],
        },
        {
          id: 'processors',
          title: '五、個人資料之提供與委託處理',
          blocks: [
            [
              '本網站不出售您的個人資料。除經您同意或依法令規定外，本網站僅於提供服務之必要範圍內，委由提供登入、主機與資料庫、網路傳輸、儲存與備份、網頁字型及流量分析等服務之業者處理相關資料，包括您的 IP 位址。',
            ],
            [
              '前述業者之伺服器主要位於日本、美國、新加坡及台灣，亦可能位於其他國家或地區。',
            ],
          ],
        },
        {
          id: 'protect',
          title: '六、個人資料之保護',
          blocks: [
            [
              '本網站採取合理之技術及管理措施，包括加密傳輸資料，並限制僅經授權之人員得接觸個人資料，以防止您的個人資料遭未經授權之存取、竄改、揭露或毀損。惟網際網路之資料傳輸無法保證絕對安全，請您妥善保管您的帳號。',
            ],
          ],
        },
        {
          id: 'delete',
          title: '七、個人資料之保存、下載與刪除',
          blocks: [
            {
              list: [
                ['帳號資料保存至您刪除帳號時為止。'],
                [
                  '您解除綁定或刪除帳號時，綁定紀錄即予刪除；自遊戲取得之公開資料，不因解除綁定或刪除帳號而刪除。',
                ],
                [
                  '您得隨時於「我的帳號」頁面下載您的資料，或使用「刪除帳號」功能自行刪除帳號及帳號資料，無須另行申請。',
                ],
                [
                  '刪除後立即生效且無法復原。備份中之既有資料，最長約於 12 個月後清除。',
                ],
              ],
            },
          ],
        },
        {
          id: 'changes',
          title: '八、本政策之修正與語言版本',
          blocks: [
            [
              '本政策如有修正，將公布於本頁面並更新日期。如擬將 Google 提供之帳號資料用於新增之目的，本網站將事先通知您並取得您的同意；其他資料如有新增之用途，將事先公告，依法須取得同意者，從其規定。',
            ],
            [
              '本政策之其他語言版本係由 AI 翻譯提供；如有歧異，以繁體中文版為準。',
            ],
          ],
        },
      ],
    },
    en: {
      title: 'Privacy Policy',
      intro:
        'Welcome to holodori-net (“this site”, “we”), an unofficial hololive Dreams database. This policy explains how we collect, use, protect and delete your personal data.',
      sections: [
        {
          id: 'scope',
          title: '1. Scope',
          blocks: [
            [
              'This policy applies to the personal data we collect, process and use when you use this site. It does not apply to other websites that we link to; please refer to their own privacy policies.',
            ],
          ],
        },
        {
          id: 'data',
          title: '2. Personal data we collect',
          blocks: [
            [
              'You can browse the game data on this site without logging in. We collect the following when you browse this site or use account features:',
            ],
            {
              list: [
                [
                  { bold: 'Browsing data' },
                  ': your IP address, device and browser information, and the pages you view, whether or not you are logged in.',
                ],
                [
                  { bold: 'Google account data' },
                  ': the account identifier, email address and name that Google provides when you log in with your Google account.',
                ],
                [
                  { bold: 'Game account links' },
                  ': the player IDs of the game accounts you link.',
                ],
              ],
            },
          ],
        },
        {
          id: 'use',
          title: '3. How we use personal data',
          blocks: [
            {
              list: [
                [
                  'Browsing data: to deliver pages, keep this site secure and understand how it is used.',
                ],
                [
                  'Account identifier: to identify you and keep your account secure.',
                ],
                [
                  'Email address: for login, account management, service-related notices and account security. We do not make it public.',
                ],
                [
                  'Name: to identify your account and to display it within the features of this site. We will inform you and obtain your consent before showing it to other users.',
                ],
                [
                  'Game account links: to verify your game accounts and provide features related to them.',
                ],
              ],
            },
          ],
        },
        {
          id: 'cookies',
          title: '4. Cookies and analytics',
          blocks: [
            [
              'We use cookies and browser storage to save your display settings, keep you logged in and load pages faster.',
            ],
            [
              'We use Google Analytics to understand how this site is used. It uses cookies to collect the pages you view, device information and your approximate location. We do not provide your email address or account identifier to Google Analytics. For more information, see ',
              {
                href: 'https://policies.google.com/technologies/partner-sites',
                text: 'How Google uses information from sites or apps that use our services',
              },
              '.',
            ],
          ],
        },
        {
          id: 'processors',
          title: '5. Sharing and service providers',
          blocks: [
            [
              'We do not sell your personal data. Except with your consent or as required by law, your data, including your IP address, is processed only by service providers that supply login, hosting and database, network delivery, storage and backup, web font and analytics services, and only to the extent necessary to provide this site.',
            ],
            [
              'Their servers are located mainly in Japan, the United States, Singapore and Taiwan, and may also be located in other countries or regions.',
            ],
          ],
        },
        {
          id: 'protect',
          title: '6. Data security',
          blocks: [
            [
              'We take reasonable technical and organizational measures, including encrypting data in transit and limiting access to personal data to authorized personnel, to protect your personal data against unauthorized access, alteration, disclosure or destruction. However, no transmission over the internet can be guaranteed to be completely secure. Please keep your account safe.',
            ],
          ],
        },
        {
          id: 'delete',
          title: '7. Retention, download and deletion',
          blocks: [
            {
              list: [
                ['We keep account data until you delete your account.'],
                [
                  'When you unlink a game account or delete your account, the link is deleted. Public data obtained from the game is not deleted when you do so.',
                ],
                [
                  'You can download your data at any time on the “My account” page, or delete your account and account data yourself with “Delete account”. No request to us is needed.',
                ],
                [
                  'Deletion takes effect immediately and cannot be undone. Existing data in backups is removed after about 12 months at the latest.',
                ],
              ],
            },
          ],
        },
        {
          id: 'changes',
          title: '8. Changes and language',
          blocks: [
            [
              'If we change this policy, we will post the new version on this page and update the date above. Before using the account data provided by Google for a new purpose, we will notify you and obtain your consent. We will announce any new use of other data in advance, and obtain your consent where the law requires it.',
            ],
            [
              'Versions of this policy in languages other than Traditional Chinese are translated by AI. If there is any discrepancy, the Traditional Chinese version prevails.',
            ],
          ],
        },
      ],
    },
    ja: {
      title: 'プライバシーポリシー',
      intro:
        'holodori-net（以下「当サイト」といいます。）をご利用いただき、ありがとうございます。当サイトは、hololive Dreams の非公式データベースサイトです。当サイトが利用者の個人情報をどのように取得、利用、保護および削除するかについて、以下の内容をよくお読みください。',
      sections: [
        {
          id: 'scope',
          title: '第1条（適用範囲）',
          blocks: [
            [
              '本ポリシーは、利用者が当サイトを利用する際の個人情報の取得、取扱いおよび利用に適用されます。当サイトからリンクする他のウェブサイトには本ポリシーは適用されません。各ウェブサイトのプライバシーポリシーをご確認ください。',
            ],
          ],
        },
        {
          id: 'data',
          title: '第2条（個人情報の取得）',
          blocks: [
            [
              '当サイトのゲームデータは、ログインすることなく閲覧できます。当サイトは、利用者がサイトを閲覧し、またはアカウント機能を利用する際に、次の情報を取得します。',
            ],
            {
              list: [
                [
                  { bold: '閲覧情報' },
                  '：当サイトの閲覧時における IP アドレス、端末およびブラウザの情報ならびに閲覧履歴（ログインの有無を問いません。）',
                ],
                [
                  { bold: 'Google アカウント情報' },
                  '：Google アカウントでログインした際に Google から提供されるアカウント識別子、メールアドレスおよび名前',
                ],
                [
                  { bold: 'ゲームアカウントの連携' },
                  '：利用者が連携したゲームアカウントのプレイヤー ID',
                ],
              ],
            },
          ],
        },
        {
          id: 'use',
          title: '第3条（個人情報の利用）',
          blocks: [
            {
              list: [
                [
                  '閲覧情報：ウェブページの提供、サイトの安全性の維持および利用状況の分析のために利用します。',
                ],
                [
                  'アカウント識別子：利用者の識別およびアカウントの安全性の維持のために利用します。',
                ],
                [
                  'メールアドレス：ログイン、アカウントの管理、サービスに関する通知およびアカウントの安全性の維持のために利用し、公開しません。',
                ],
                [
                  '名前：利用者のアカウントを識別し、当サイトのサービス機能内に表示するために利用します。他の利用者に表示する必要がある場合は、事前に利用者に通知し、同意を得ます。',
                ],
                [
                  'ゲームアカウントの連携：利用者のゲームアカウントの確認および当該アカウントに関連するサービス機能の提供のために利用します。',
                ],
              ],
            },
          ],
        },
        {
          id: 'cookies',
          title: '第4条（Cookie の使用およびアクセス解析）',
          blocks: [
            [
              '当サイトは、表示設定の保存、ログイン状態の維持およびページの読み込みの高速化のために、Cookie およびブラウザのストレージを使用します。',
            ],
            [
              '当サイトは、利用状況を分析するために Google Analytics を使用しています。同サービスは、Cookie を通じて、閲覧したページ、端末の情報およびおおよその位置情報を収集します。当サイトが、利用者のメールアドレスまたはアカウント識別子を同サービスに提供することはありません。詳細は、',
              {
                href: 'https://policies.google.com/technologies/partner-sites',
                text: 'Google のサービスを使用するサイトやアプリから収集した情報の Google による使用',
              },
              'をご覧ください。',
            ],
          ],
        },
        {
          id: 'processors',
          title: '第5条（個人情報の提供および委託）',
          blocks: [
            [
              '当サイトは、利用者の個人情報を販売しません。利用者の同意がある場合または法令に基づく場合を除き、当サイトは、サービスの提供に必要な範囲に限り、ログイン、ホスティングおよびデータベース、ネットワーク配信、保管およびバックアップ、ウェブフォントならびにアクセス解析等のサービスを提供する事業者に、IP アドレスを含む関連情報の取扱いを委託します。',
            ],
            [
              '前項の事業者のサーバーは、主に日本、米国、シンガポールおよび台湾に所在しますが、その他の国または地域に所在する場合もあります。',
            ],
          ],
        },
        {
          id: 'protect',
          title: '第6条（個人情報の保護）',
          blocks: [
            [
              '当サイトは、利用者の個人情報への不正なアクセス、改ざん、漏えいまたは毀損を防止するため、通信の暗号化、個人情報に接することができる者を権限のある者に限定することを含む、合理的な技術的および管理的措置を講じます。ただし、インターネット上のデータ通信について、完全な安全性を保証することはできません。利用者ご自身においても、アカウントを適切に管理してください。',
            ],
          ],
        },
        {
          id: 'delete',
          title: '第7条（個人情報の保存、ダウンロードおよび削除）',
          blocks: [
            {
              list: [
                [
                  'アカウント情報は、利用者がアカウントを削除するまで保存します。',
                ],
                [
                  '利用者が連携を解除し、またはアカウントを削除した場合、連携の記録は削除されます。ゲームから取得した公開データは、連携の解除またはアカウントの削除によっては削除されません。',
                ],
                [
                  '利用者は、いつでも「マイアカウント」ページにおいて自己のデータをダウンロードし、または「アカウントを削除」機能によりアカウントおよびアカウント情報を自ら削除することができます。別途の申請は必要ありません。',
                ],
                [
                  '削除は直ちに効力を生じ、取り消すことはできません。バックアップに含まれる既存のデータは、最長で約 12 か月後に消去されます。',
                ],
              ],
            },
          ],
        },
        {
          id: 'changes',
          title: '第8条（本ポリシーの変更および言語）',
          blocks: [
            [
              '本ポリシーを変更する場合は、本ページに掲載し、更新日を改めます。Google から提供されたアカウント情報を新たな目的に利用しようとする場合は、事前に利用者に通知し、同意を得ます。その他の情報を新たな目的に利用する場合は、事前に公表し、法令により同意が必要なときは、これに従います。',
            ],
            [
              '本ポリシーの繁体字中国語版以外の言語版は、AI による翻訳で提供しています。内容に相違がある場合は、繁体字中国語版が優先します。',
            ],
          ],
        },
      ],
    },
  },
};
