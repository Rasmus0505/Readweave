import type { Lesson } from './model.ts'

export const demo: Lesson = {
  id: 'a:sample',
  title: '雨停之前，去读一本书',
  site: '织读原创 · 练习短文',
  position: 0,
  savedAt: 0,
  notes: {},
  paragraphs: [
    '昨晚的天气预报说，今天会有大雨。我还是决定出门，去河边的咖啡店读书。',
    'The match was called off owing to adverse weather conditions. For once, I had a whole afternoon to myself.',
    '这家咖啡店周末提供免费续杯。窗边的位子上，有人正低头画着街道的轮廓。',
    'I sat by the window and opened a book about sustainable cities. The writer asked a simple question: What would change if everyone lived within a short walk of a park?',
    '作者从公共交通谈到空气质量，又把话题带回日常生活。原来城市可以从一扇窗户开始观察。',
    'Outside, two children were racing paper boats along the edge of the road. A stranger stopped to help them clear a path through the leaves.',
    'By the time the rain stopped, I had read only twelve pages. But the street I walked home along felt like a completely different place.',
  ],
}
export const checks = [
  [
    ['The bag is on the chair.', 'Where is the bag?', '椅子上', '门边', '床下'],
    ['Leo has two cats but no dogs.', 'Leo 养了几只狗？', '没有', '一只', '两只'],
    ['It is cold, so Mia puts on a coat.', 'Mia 为什么穿外套？', '天冷', '下雨', '要睡觉'],
  ],
  [
    ['The last bus leaves at six. We arrive at five.', 'Will we miss the bus?', '不会', '一定会', '车已取消'],
    [
      'Ana walks to school on sunny days. Today she took a bus because of the rain.',
      'Why did Ana take a bus?',
      'It was raining.',
      'It was sunny.',
      'She was late.',
    ],
    ['Please turn off the light before you leave.', 'What should happen first?', '关灯', '离开', '开灯'],
  ],
  [
    [
      'The soup was too hot to eat, so we waited.',
      'What did we wait for?',
      'The soup to cool.',
      'More soup.',
      'The cook to arrive.',
    ],
    [
      'Even though the train left late, it got to the city on time.',
      'What was delayed?',
      'Departure only.',
      'Arrival only.',
      'Both.',
    ],
    [
      'I borrowed a novel from Sam last week and returned it yesterday.',
      'Who has the novel now?',
      'Sam',
      'The narrator',
      'A shop',
    ],
  ],
  [
    [
      'A ticket includes lunch unless you book the evening tour.',
      'Who needs a separate meal?',
      'Evening visitors.',
      'Everyone.',
      'Morning visitors.',
    ],
    [
      'Most members voted to postpone the trip rather than call it off.',
      'What do they prefer?',
      'Going later.',
      'Cancelling the trip.',
      'Leaving early.',
    ],
    [
      'The device works without a network, provided that the map was saved earlier.',
      'What is essential for offline use?',
      'A downloaded map.',
      'A new account.',
      'A stronger signal.',
    ],
  ],
  [
    [
      'Had I known the library was closed, I would have stayed home.',
      'Which claim is best supported?',
      'I did not know about the closure.',
      'I knew and stayed home.',
      'The library was open.',
    ],
    [
      'The pilot attracted fewer riders than expected, yet those who joined returned frequently.',
      'What was the main weakness?',
      'Initial uptake.',
      'Retention.',
      'Reliability.',
    ],
    [
      'The increase in applications coincided with lower fees, but the survey did not establish causation.',
      'Which claim is justified?',
      'The changes happened together.',
      'Fees caused the increase.',
      'Lower fees had no effect.',
    ],
  ],
  [
    [
      'The panel stopped short of endorsing the plan, citing the paucity of independent evidence.',
      'What did the panel do?',
      'Withheld approval.',
      'Endorsed it with minor changes.',
      'Dismissed independent evidence.',
    ],
    [
      'Far from undermining the account, the discrepancy lends credence to the claim that the reports were independent.',
      'How is the discrepancy interpreted?',
      'It supports independence.',
      'It invalidates all reports.',
      'It proves a shared source.',
    ],
    [
      'The proposal is not without merit, though its benefits hinge on a premise the authors leave untested.',
      'What is the main reservation?',
      'An unverified assumption.',
      'A lack of benefits altogether.',
      'An inaccurate calculation.',
    ],
  ],
  [
    [
      'If the concession was intended to placate detractors, its effect was, if anything, to embolden them.',
      'Which implication best fits?',
      'Critics grew more assertive.',
      'Critics were appeased.',
      'The concession was withdrawn.',
    ],
    [
      'The ostensible precision of the estimate belies the tenuousness of the assumptions underpinning it.',
      'What does the author imply?',
      'The precision is misleading.',
      'The assumptions ensure accuracy.',
      'The estimate is deliberately vague.',
    ],
    [
      'To read the silence as acquiescence is to presuppose the very freedom to dissent that is in dispute.',
      'What flaw is identified?',
      'Assuming a contested condition.',
      'Equating dissent with agreement.',
      'Ignoring an explicit objection.',
    ],
  ],
]
export const levelSamples = checks.map((questions) => questions[0][0])
export const levelNotes = [
  '从图片、短词和简单指令开始',
  '能读懂简单的日常语句',
  '能看懂常见的事务和短消息',
  '能抓住熟悉主题文章的大意',
  '能读懂较复杂的新闻和议论',
  '能处理抽象概念、长句和言外之意',
  '能分辨细微的语气、修辞和论证',
]
