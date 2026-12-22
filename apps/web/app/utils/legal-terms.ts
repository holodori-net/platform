import type { LegalDocument } from './legal';

/**
 * The terms of service (P6Terms, P6TermsEn). The two languages match clause by
 * clause: change both, and the date, together (CONTRIBUTING.md, "Privacy
 * policy and terms of service").
 */
export const termsOfService: LegalDocument = {
  updated: '2026/12/22',
  texts: {
    'zh-TW': {
      title: '服務條款',
      intro:
        '歡迎使用 holodori-net（以下稱「本網站」）。使用本網站前，請詳閱下列服務條款（以下稱「本條款」）。',
      sections: [
        {
          id: 'accept',
          title: '一、認知與接受條款',
          blocks: [
            [
              '您使用本網站，即表示您已閱讀、瞭解並同意遵守本條款。如您不同意本條款之內容，請停止使用本網站。',
            ],
          ],
        },
        {
          id: 'about',
          title: '二、服務性質',
          blocks: [
            [
              '本網站為玩家自行製作之非官方網站，與 hololive Dreams 之營運方並無隸屬或合作關係，亦未受其委託。遊戲本身之使用規範，以官方條款為準。',
            ],
          ],
        },
        {
          id: 'account',
          title: '三、帳號與遊戲帳號綁定',
          blocks: [
            {
              list: [
                [
                  '您得以本網站提供之登入方式建立及使用帳號，並請妥善保管您的登入資訊。',
                ],
                [
                  '您僅得綁定本人所有之遊戲帳號。如該遊戲帳號經其他帳號完成驗證，綁定關係將移轉至該帳號。',
                ],
                ['您得隨時於「我的帳號」頁面刪除帳號。'],
                [
                  '本網站對您個人資料之處理，依\u00a0',
                  { href: '/privacy', text: '隱私權政策' },
                  '\u00a0辦理。',
                ],
              ],
            },
          ],
        },
        {
          id: 'conduct',
          title: '四、使用者之義務',
          blocks: [
            [
              '您不得利用本網站從事違法或侵害他人權益之行為，亦不得以任何方式干擾本網站之正常運作。如您違反本條款，本網站得限制或終止您使用本網站之全部或部分服務。',
            ],
          ],
        },
        {
          id: 'ip',
          title: '五、智慧財產權',
          blocks: [
            [
              '本網站所載遊戲之圖片、文字、角色及其他素材，其著作權及相關權利歸屬各權利人所有。',
            ],
          ],
        },
        {
          id: 'service',
          title: '六、服務之中斷與變更',
          blocks: [
            [
              '本網站免費提供服務，並可能因維護、故障或其他事由中斷，亦得變更或終止全部或部分服務，不保證服務持續可用。',
            ],
          ],
        },
        {
          id: 'warranty',
          title: '七、免責聲明',
          blocks: [
            {
              list: [
                [
                  '本網站之內容係依現況提供。遊戲資料由系統自動整理，可能有錯誤或更新延遲之情形，實際內容以遊戲內顯示為準。',
                ],
                [
                  '於法律允許之最大範圍內，本網站就您因使用本網站所生之損害，不負賠償責任。',
                ],
              ],
            },
          ],
        },
        {
          id: 'tchanges',
          title: '八、本條款之修改與語言版本',
          blocks: [
            [
              '本條款如有修改，將公布於本頁面並更新日期；如有重大變更，本網站將事先公告。您於修改後繼續使用本網站，視為同意修改後之內容。',
            ],
            ['本條款提供繁體中文及英文版本；如有歧異，以繁體中文版為準。'],
          ],
        },
      ],
    },
    en: {
      title: 'Terms of Service',
      intro:
        'Welcome to holodori-net (“this site”, “we”). Please read these Terms of Service (“these terms”) before using this site.',
      sections: [
        {
          id: 'accept',
          title: '1. Acceptance of terms',
          blocks: [
            [
              'By using this site, you confirm that you have read, understood and agree to these terms. If you do not agree, please stop using this site.',
            ],
          ],
        },
        {
          id: 'about',
          title: '2. Nature of the service',
          blocks: [
            [
              'This site is an unofficial, player-made website. It is not affiliated with, or commissioned by, the operators of hololive Dreams. Use of the game itself is governed by its official terms.',
            ],
          ],
        },
        {
          id: 'account',
          title: '3. Accounts and game account linking',
          blocks: [
            {
              list: [
                [
                  'You can create and use an account through the login methods this site provides. Please keep your login details safe.',
                ],
                [
                  'You may link only game accounts that belong to you. If another account completes verification for the same game account, the link moves to that account.',
                ],
                [
                  'You can delete your account at any time on the “My account” page.',
                ],
                [
                  'We handle your personal data in accordance with the ',
                  { href: '/privacy', text: 'Privacy Policy' },
                  '.',
                ],
              ],
            },
          ],
        },
        {
          id: 'conduct',
          title: '4. Your responsibilities',
          blocks: [
            [
              'You may not use this site for any activity that is unlawful or infringes the rights of others, or interfere with its normal operation in any way. If you violate these terms, we may restrict or terminate your use of all or part of this site.',
            ],
          ],
        },
        {
          id: 'ip',
          title: '5. Intellectual property',
          blocks: [
            [
              'Copyright and related rights in the game’s images, text, characters and other materials on this site belong to their respective owners.',
            ],
          ],
        },
        {
          id: 'service',
          title: '6. Interruption and changes to the service',
          blocks: [
            [
              'This site is provided free of charge. It may be interrupted for maintenance, failures or other reasons, and we may change or discontinue all or part of it. We do not guarantee that it will always be available.',
            ],
          ],
        },
        {
          id: 'warranty',
          title: '7. Disclaimer',
          blocks: [
            {
              list: [
                [
                  'The content of this site is provided “as is”. Game data is compiled automatically and may contain errors or be out of date; what is shown in the game prevails.',
                ],
                [
                  'To the maximum extent permitted by law, we are not liable for any damages arising from your use of this site.',
                ],
              ],
            },
          ],
        },
        {
          id: 'tchanges',
          title: '8. Changes and language',
          blocks: [
            [
              'If we change these terms, we will post the new version on this page and update the date above. We will announce material changes in advance. By continuing to use this site after a change, you agree to the revised terms.',
            ],
            [
              'These terms are provided in Traditional Chinese and English. If there is any discrepancy, the Traditional Chinese version prevails.',
            ],
          ],
        },
      ],
    },
  },
};
