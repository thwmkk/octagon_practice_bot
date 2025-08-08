const { Sequelize, DataTypes } = require('sequelize');
require('dotenv').config();

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    dialect: 'mysql',
    logging: false
  }
);

const User = require('./User')(sequelize, DataTypes);
const Group = require('./Group')(sequelize, DataTypes);
const PendingGroup = require('./PendingGroup')(sequelize, DataTypes);
const UserGroup = require('./UserGroup')(sequelize, DataTypes);
const Subject = require('./Subject')(sequelize, DataTypes);
const Task = require('./Task')(sequelize, DataTypes);

const models = {
  User,
  Group,
  PendingGroup,
  UserGroup,
  Subject,
  Task
};

// Вызов associate для всех моделей
Object.values(models).forEach(model => {
  if (model.associate) {
    model.associate(models);
  }
});

module.exports = {
  ...models,
  sequelize,
  Sequelize
};
