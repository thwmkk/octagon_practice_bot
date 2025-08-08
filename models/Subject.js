module.exports = (sequelize, DataTypes) => {
  const Subject = sequelize.define('Subject', {
    name: {
      type: DataTypes.STRING,
      allowNull: false
    },
    status: {
      type: DataTypes.ENUM('active', 'pending', 'rejected'),
      defaultValue: 'pending'
    },
    isCommon: {
  type: DataTypes.BOOLEAN,
  allowNull: false,
  defaultValue: false
}

  });

  Subject.associate = models => {
    Subject.belongsTo(models.Group, {
      foreignKey: 'groupId',
      as: 'group',
      allowNull: false
    });
    Subject.belongsTo(models.User, {
      foreignKey: 'userId',
      as: 'user',
      allowNull: false
    });
    Subject.hasMany(models.Task, {
      foreignKey: 'subjectId',
      as: 'tasks'
    });
  };

  return Subject;
};
