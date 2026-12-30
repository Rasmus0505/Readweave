import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial, levelDefaults } from '../src/model.ts'
import { offlineRewrite } from '../src/offline.ts'
import { extraSimplifications } from '../src/simplifications.ts'

test('extra simplifications are literal, unique, deterministic, and active only at simpler levels', () => {
  const reader = initial(),
    advanced = initial(),
    seen = new Set()
  Object.assign(advanced.profile, levelDefaults(4))
  for (const [term, short] of extraSimplifications) {
    assert.match(term, /^[a-z]+(?: [a-z]+)+$/)
    assert.match(short, /^[a-z]+(?: [a-z]+)*$/)
    assert.equal(seen.has(term), false, term)
    seen.add(term)
    assert.ok(short.length < term.length, term)
    assert.equal(offlineRewrite(term, reader), short)
    assert.equal(offlineRewrite(short, reader), short)
    assert.equal(offlineRewrite(term, advanced), term)
  }
})
test('travel and news keep dates, quantities, exceptions, and negative statements intact', () => {
  const reader = initial()
  assert.equal(
    offlineRewrite('Despite the fact that 2 routes closed, fares did not rise in 2025.', reader),
    'Although 2 routes closed, fares did not rise in 2025.',
  )
  assert.equal(
    offlineRewrite(
      'The hotel is within easy walking distance of the station and is easily accessible by bus.',
      reader,
    ),
    'The hotel is a short walk from the station and is easy to reach by bus.',
  )
  assert.equal(
    offlineRewrite('All rooms except the suite include breakfast at no additional cost.', reader),
    'All rooms except the suite include breakfast at no extra cost.',
  )
})
test('technical and study passages retain tense, agreement, and active or passive voice', () => {
  const reader = initial()
  for (const [source, expected] of [
    ['The browser makes use of a cache.', 'The browser uses a cache.'],
    ['Both systems made use of local files.', 'Both systems used local files.'],
    ['They did not make use of the logs.', 'They did not use the logs.'],
    ['The teacher took into consideration all 12 answers.', 'The teacher considered all 12 answers.'],
    ['Every answer was taken into consideration.', 'Every answer was considered.'],
    ['The team has conducted a review of the code.', 'The team has reviewed the code.'],
    ['Students can provide an explanation of the result.', 'Students can explain the result.'],
    ['UPDATED ON A WEEKLY BASIS', 'UPDATED WEEKLY'],
  ]) {
    assert.equal(offlineRewrite(source, reader), expected)
  }
})
test('leave related but distinct constructions, compounds and private text alone', () => {
  for (const source of [
    'The students made a decision together.',
    'They came to the conclusion of the book.',
    'The slowdown was seen as a result of the weather.',
    'The plan was effective in a similar situation.',
    'The interface is easily accessible to readers.',
    'The data is easily accessible by authorized users.',
    'The pre-made use of templates was unusual.',
    'Store the draft in make use of.txt.',
    'Email me at reader@example.org on a weekly basis.',
  ]) {
    assert.equal(offlineRewrite(source, initial()), source)
  }
})
