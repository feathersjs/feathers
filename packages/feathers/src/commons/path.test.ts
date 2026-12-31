import { describe, it } from 'vitest'
import { strict as assert } from 'assert'
import { stripSlashes } from './index.js'

describe('feathers/commons path', () => {
  it('stripSlashes', () => {
    assert.equal(stripSlashes('some/thing'), 'some/thing')
    assert.equal(stripSlashes('/some/thing'), 'some/thing')
    assert.equal(stripSlashes('some/thing/'), 'some/thing')
    assert.equal(stripSlashes('/some/thing/'), 'some/thing')
    assert.equal(stripSlashes('//some/thing/'), 'some/thing')
    assert.equal(stripSlashes('//some//thing////'), 'some//thing')
    assert.equal(stripSlashes('///'), '')
    assert.equal(stripSlashes(''), '')
  })

  it('stripSlashes takes linear time for paths with many slashes', () => {
    const path = `a${'/'.repeat(500_000)}b`
    const start = performance.now()

    assert.equal(stripSlashes(`/${path}/`), path)
    assert.ok(performance.now() - start < 1000)
  })
})
