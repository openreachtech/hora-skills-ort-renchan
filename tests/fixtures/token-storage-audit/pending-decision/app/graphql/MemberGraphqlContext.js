export default class MemberGraphqlContext {
  constructor ({
    AccessTokenModel,
  }) {
    this.AccessTokenModel = AccessTokenModel
  }

  static create ({
    AccessTokenModel,
  }) {
    return new this({
      AccessTokenModel,
    })
  }

  async findUser ({
    accessToken,
    requestedAt,
  }) {
    const accessTokenEntity = await this.AccessTokenModel.findOne({
      where: {
        accessToken,
      },
    })

    if (!accessTokenEntity) {
      return null
    }

    if (accessTokenEntity.expiredAt <= requestedAt) {
      return null
    }

    return accessTokenEntity.memberId
  }
}
