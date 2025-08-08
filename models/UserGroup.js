module.exports = (sequelize, DataTypes) => {
  const UserGroup = sequelize.define('UserGroup', {
    roleInGroup: {
      type: DataTypes.ENUM('member', 'curator'),
      allowNull: false,
      defaultValue: 'member'
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'Users',
        key: 'id'
      }
    },
    groupId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'Groups',
        key: 'id'
      }
    }
  }, {
    tableName: 'user_groups',
    timestamps: true,
    indexes: [
      {
        unique: true,
        fields: ['userId', 'groupId']
      }
    ]
  });

  return UserGroup;
};