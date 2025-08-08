const { User, Group, PendingGroup } = require('../models');

module.exports = {
  // Установка роли пользователя
  async setUserRole(telegramId, role) {
    const [user] = await User.findOrCreate({
      where: { telegramId },
      defaults: { telegramId, role }
    });
    
    if (user.role !== role) {
      await user.update({ role });
    }
    
    return user;
  },

  // Получение пользователя по telegramId
  async getUser(telegramId) {
    return await User.findOne({ 
      where: { telegramId },
      include: [{
        model: Group,
        as: 'groups',
        through: { attributes: ['roleInGroup'] }
      }]
    });
  },

  // Проверка прав администратора
  async isAdmin(telegramId) {
    const user = await User.findOne({ where: { telegramId } });
    return user?.role === 'admin';
  }
};