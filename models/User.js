module.exports = (sequelize, DataTypes) => {
  const User = sequelize.define('User', {
    telegramId: { 
      type: DataTypes.STRING, 
      allowNull: false,
      unique: true 
    },
    username: {
      type: DataTypes.STRING,
      allowNull: true
    },
    firstName: {
      type: DataTypes.STRING,
      allowNull: false
    },
    lastName: {
      type: DataTypes.STRING,
      allowNull: true
    },
    role: { 
      type: DataTypes.ENUM('student', 'curator', 'admin'),
      allowNull: false,
      defaultValue: 'student'
    }
  });

  User.associate = (models) => {
    // Связь с группами через UserGroup
    User.belongsToMany(models.Group, {
      through: models.UserGroup,
      as: 'UserGroups',
      foreignKey: 'userId'
    });

    // Связь с созданными задачами
    //User.hasMany(models.Task, {
      //foreignKey: 'userId',
      //as: 'Tasks'
    //});

    // Связь с заявками на группы
    User.hasMany(models.PendingGroup, {
      foreignKey: 'requestedById',
      as: 'GroupRequests'
    });
  };
  
  return User;
};