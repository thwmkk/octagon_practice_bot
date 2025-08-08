module.exports = (sequelize, DataTypes) => {
  const PendingGroup = sequelize.define('PendingGroup', {
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true
    },
    status: {
      type: DataTypes.ENUM('pending', 'approved', 'rejected'),
      defaultValue: 'pending'
    },
    requestedById: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'Users',
        key: 'id'
      }
    },
    approvedGroupId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'Groups',
        key: 'id'
      }
    }
  });

  PendingGroup.associate = (models) => {
    PendingGroup.belongsTo(models.User, {
      foreignKey: 'requestedById',
      as: 'Requester'
    });
    PendingGroup.belongsTo(models.Group, {
      foreignKey: 'approvedGroupId',
      as: 'ApprovedGroup'
    });
  };

  return PendingGroup;
};