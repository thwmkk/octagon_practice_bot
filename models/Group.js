module.exports = (sequelize, DataTypes) => {
  const Group = sequelize.define('Group', {
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      validate: {
        notEmpty: true
      }
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true
    }
  });

Group.associate = (models) => {
  Group.belongsToMany(models.User, {
    through: models.UserGroup,
    as: 'GroupUsers', // Симметричный алиас
    foreignKey: 'groupId'
  });

    // Связь с одобренной заявкой
    Group.hasOne(models.PendingGroup, {
      foreignKey: 'approvedGroupId',
      as: 'ApprovalRequest'
    });

    // Связь с предметами
   /* Group.hasMany(models.Subject, {
      foreignKey: 'groupId',
      as: 'Subjects'
    });

    // Связь с задачами
    Group.hasMany(models.Task, {
      foreignKey: 'groupId',
      as: 'Tasks'
    });*/
  };

  return Group;
};