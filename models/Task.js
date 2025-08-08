module.exports = (sequelize, DataTypes) => {
  const Task = sequelize.define('Task', {
    title: {
      type: DataTypes.STRING,
      allowNull: false
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    deadline: {
      type: DataTypes.DATE,
      allowNull: false
    },
    status: {
      type: DataTypes.ENUM('pending', 'completed', 'rejected'),
      defaultValue: 'pending'
    },
    scope: {
      type: DataTypes.ENUM('personal', 'group'),
      defaultValue: 'personal'
    },
  /*  approved: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    } */
  });

  Task.associate = models => {
    Task.belongsTo(models.User, {
      foreignKey: {
        name: 'userId',
        allowNull: false
      },
      as: 'user',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE'
    });
    Task.belongsTo(models.Group, {
      foreignKey: {
        name: 'groupId',
        allowNull: true 
      },
      as: 'group',
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });
    Task.belongsTo(models.Subject, {
      foreignKey: {
        name: 'subjectId',
        allowNull: true
      },
      as: 'subject',
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });
  };

  return Task;
};
