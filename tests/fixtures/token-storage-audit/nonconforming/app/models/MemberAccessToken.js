const ACCESS_TOKEN_TTL_MILLISECONDS = 15 * 60 * 1000

export default class MemberAccessToken {
  static createAttributes ({
    DataTypes,
  }) {
    return {
      memberId: {
        type: DataTypes.BIGINT,
        allowNull: false,
      },
      accessToken: {
        type: DataTypes.STRING(191),
        allowNull: false,
        unique: true,
      },
      sessionKey: {
        type: DataTypes.STRING(191),
        allowNull: false,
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

  static createExpiredAt ({
    generatedAt,
  }) {
    return new Date(generatedAt.getTime() + ACCESS_TOKEN_TTL_MILLISECONDS)
  }

  static buildWithGeneratedAttributes ({
    memberId,
    sessionKey,
    accessToken,
    generatedAt,
  }) {
    return this.build({
      memberId,
      sessionKey,
      accessToken,
      generatedAt,
      expiredAt: this.createExpiredAt({
        generatedAt,
      }),
    })
  }
}
