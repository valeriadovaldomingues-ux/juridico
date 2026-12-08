import { describe, expect, it } from 'vitest'
import { destacarTrecho, rotuloPapeis } from './sugestoes'

describe('destacarTrecho', () => {
  it('separa o trecho digitado, sem diferenciar maiúsculas', () => {
    expect(destacarTrecho('RTI INDUSTRIA LTDA', 'rti')).toEqual(['', 'RTI', ' INDUSTRIA LTDA'])
  })
  it('ignora acento e preserva a grafia original', () => {
    expect(destacarTrecho('POSTO CARIJÓ LTDA', 'carijo')).toEqual(['POSTO ', 'CARIJÓ', ' LTDA'])
  })
  it('prefere o começo de uma palavra ao meio de outra', () => {
    expect(destacarTrecho('MARTINS E RTI', 'rti')).toEqual(['MARTINS E ', 'RTI', ''])
  })
  it('sem ocorrência literal, devolve o nome inteiro sem destaque', () => {
    expect(destacarTrecho('S&M SERVIÇOS', 'sm')).toEqual(['S&M SERVIÇOS', '', ''])
  })
})

describe('rotuloPapeis', () => {
  it('traduz os papéis na ordem cliente, parte contrária, envolvido', () => {
    expect(rotuloPapeis(['envolvido', 'contraria', 'cliente'])).toBe('Cliente · Parte contrária · Envolvido')
  })
})
