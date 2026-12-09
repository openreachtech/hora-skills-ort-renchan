import {
  randomBytes,
} from 'node:crypto'

export default class SessionClerk {
  constructor ({
    AccessTokenModel,
    RefreshTokenModel,
  }) {
    this.AccessTokenModel = AccessTokenModel
    this.RefreshTokenModel = RefreshTokenModel
  }

  static create ({
    AccessTokenModel,
    RefreshTokenModel,
  }) {
    return new this({
      AccessTokenModel,
      RefreshTokenModel,
    })
  }

  async saveSession ({
    memberId,
    now,
  }) {
    const sessionKey = randomBytes(32)
      .toString('hex')
    const accessToken = randomBytes(32)
      .toString('hex')
    const refreshToken = randomBytes(32)
      .toString('hex')

    await this.AccessTokenModel.buildWithGeneratedAttributes({
      memberId,
      sessionKey,
      accessToken,
      generatedAt: now,
    })
      .save()

    await this.RefreshTokenModel.buildWithGeneratedAttributes({
      memberId,
      sessionKey,
      refreshToken,
      generatedAt: now,
    })
      .save()

    return {
      accessToken,
      refreshToken,
    }
  }

  async findRefreshToken ({
    refreshToken,
  }) {
    return this.RefreshTokenModel.findOne({
      where: {
        tokenHash: this.RefreshTokenModel.hashToken({
          token: refreshToken,
        }),
      },
    })
  }

  async revokeSession ({
    sessionKey,
    now,
  }) {
    await this.RefreshTokenModel.update(
      {
        revokedAt: now,
      },
      {
        where: {
          sessionKey,
          revokedAt: null,
        },
      }
    )

    return this.AccessTokenModel.destroy({
      where: {
        sessionKey,
      },
    })
  }
}
