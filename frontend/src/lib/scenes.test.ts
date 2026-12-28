import { ANY_SCENE, countScenes, mainScene, sceneAt } from './scenes'

describe('sceneAt', () => {
  const scenes = [
    { start: 0, scene: '交通旅行' },
    { start: 60.5, scene: '吃飯點餐' },
  ]

  it('finds the scene that a moment is in', () => {
    expect(sceneAt(scenes, 60.4)).toBe('交通旅行')
    expect(sceneAt(scenes, 60.5)).toBe('吃飯點餐')
    expect(sceneAt([], 3)).toBe('')
    expect(sceneAt(undefined, 3)).toBe('')
  })
})

describe('mainScene', () => {
  const sizes = new Map([
    ['吃飯點餐', 400],
    ['工作', 100],
    ['購物', 100],
    ['學校', 100],
    ['交通旅行', 300],
  ])
  const scene = (uses: Record<string, number>) =>
    mainScene(new Map(Object.entries(uses)), sizes)

  it('takes the scene that uses a rare word most, for its size', () => {
    expect(scene({ 學校: 1 })).toBe('學校')
    expect(scene({ 吃飯點餐: 3, 工作: 2 })).toBe('工作')
    expect(scene({ 吃飯點餐: 5, 工作: 1 })).toBe('吃飯點餐')
  })

  it('gives a word of many scenes one only when it stands out', () => {
    expect(scene({ 吃飯點餐: 40, 工作: 11, 購物: 9, 學校: 10 })).toBe(
      ANY_SCENE,
    )
    expect(scene({ 吃飯點餐: 2, 工作: 1, 購物: 20, 學校: 1 })).toBe('購物')
  })

  it('leaves out the sentences without a scene', () => {
    expect(scene({ '': 5 })).toBe('')
    expect(scene({ '': 5, 工作: 1 })).toBe('工作')
  })
})

describe('countScenes', () => {
  it('counts each scene, the most frequent first', () => {
    expect(countScenes(['工作', '', '購物', '購物'])).toEqual([
      ['購物', 2],
      ['工作', 1],
    ])
  })
})
