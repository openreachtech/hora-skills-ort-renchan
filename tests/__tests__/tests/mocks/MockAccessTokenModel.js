import MockAccessTokenModel from '../../../mocks/MockAccessTokenModel.js'

describe('MockAccessTokenModel', () => {
  describe('.create()', () => {
    describe('should answer findOne() with no row', () => {
      test('findOne()', async () => {
        const AccessTokenModel = MockAccessTokenModel.create()

        const received = await AccessTokenModel.findOne({
          where: {
            accessToken: 'access-token',
          },
        })

        expect(received)
          .toBeNull()
      })
    })
  })
})
