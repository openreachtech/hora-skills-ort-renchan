export default class MockAccessTokenModel {
  static create () {
    return {
      findOne: async () => null,
    }
  }
}
