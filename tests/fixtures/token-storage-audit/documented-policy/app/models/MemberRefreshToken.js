import {
  createHash,
} from 'node:crypto'

const REFRESH_TOKEN_TTL_MILLISECONDS = 14 * 24 * 60 * 60 * 1000

export default class MemberRefreshToken {
  static createAttributes ({
    DataTypes,
  }) {
    return {
      memberId: {
        type: DataTypes.BIGINT,
        allowNull: false,
      },
      tokenHash: {
        type: DataTypes.STRING(191),
        allowNull: false,
        unique: true,
      },
      sessionKey: {
        type: DataTypes.STRING(191),
        allowNull: false,
      },
      usedAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      revokedAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      generatedAt: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      expiredAt: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    }
  }

  static hashToken ({
    token,
  }) {
    return createHash('sha256')
      .update(token)
      .digest('hex')
  }

  static createExpiredAt ({
    generatedAt,
  }) {
    return new Date(generatedAt.getTime() + REFRESH_TOKEN_TTL_MILLISECONDS)
  }

  static buildWithGeneratedAttributes ({
    memberId,
    sessionKey,
    refreshToken,
    generatedAt,
  }) {
    return this.build({
      memberId,
      sessionKey,
      tokenHash: this.hashToken({
        token: refreshToken,
      }),
      generatedAt,
      expiredAt: this.createExpiredAt({
        generatedAt,
      }),
      usedAt: null,
      revokedAt: null,
    })
  }
}
