const { User, Group, PendingGroup, UserGroup, sequelize } = require('../models');
const { Op } = require('sequelize');

class AdminService {
  constructor(bot, userStates) {
    this.bot = bot;
    this.userStates = userStates;
    
    // Обработчик пересланных сообщений
    this.bot.on('message', (msg) => {
      if (this.userStates[msg.chat.id]?.startsWith('assign_curator_')) {
        this.handleForwardedMessage(msg.chat.id, msg);
      }
    });
  }

  async handleCallback(chatId, data, callbackQueryId) {
    if (data === 'manage_groups') {
      await this.showAllGroups(chatId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data === 'pending_groups') {
      await this.showPendingGroups(chatId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('view_pending_group_')) {
      const id = data.split('_')[3];
      await this.showPendingGroupDetails(chatId, id);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('approve_group_')) {
      const id = data.split('_')[2];
      await this.approveGroup(chatId, id);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('reject_group_')) {
      const id = data.split('_')[2];
      await this.rejectGroup(chatId, id);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('manage_group_')) {
      const id = data.split('_')[2];
      await this.showGroupManagement(chatId, id);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('assign_curator_')) {
      const id = data.split('_')[2];
      await this.promptAssignCurator(chatId, id);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('edit_group_')) {
      const id = data.split('_')[2];
      await this.promptEditGroupName(chatId, id);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('delete_group_')) {
      const id = data.split('_')[2];
      await this.deleteGroup(chatId, id);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    await this.bot.answerCallbackQuery(callbackQueryId, { text: 'Неизвестная команда.' });
  }

  async showMainMenu(chatId) {
    const keyboard = [
      [{ text: 'Управление группами', callback_data: 'manage_groups' }],
      [{ text: 'Заявки на группы', callback_data: 'pending_groups' }]
    ];
    await this.bot.sendMessage(chatId, 'Главное меню администратора:', {
      reply_markup: { inline_keyboard: keyboard }
    });
  }

  // --- Методы для работы с группами и заявками (копия из вашего кода, адаптированная) ---

  async showPendingGroups(chatId) {
    try {
      const pendingGroups = await PendingGroup.findAll({
        where: { status: 'pending' },
        include: [{ model: User, as: 'Requester' }]
      });

      if (pendingGroups.length === 0) {
        return await this.bot.sendMessage(chatId, 'Нет групп на рассмотрении.');
      }

      const keyboard = pendingGroups.map(group => [{
        text: `${group.name} (от ${group.Requester.username || group.Requester.firstName})`,
        callback_data: `view_pending_group_${group.id}`
      }]);

      await this.bot.sendMessage(chatId, 'Группы на рассмотрении:', {
        reply_markup: { inline_keyboard: keyboard }
      });
    } catch (error) {
      console.error('Error showing pending groups:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке списка заявок.');
    }
  }

  async showPendingGroupDetails(chatId, pendingGroupId) {
    try {
      const group = await PendingGroup.findByPk(pendingGroupId, {
        include: [{ model: User, as: 'Requester' }]
      });

      if (!group) {
        return await this.bot.sendMessage(chatId, 'Заявка не найдена.');
      }

      await this.bot.sendMessage(
        chatId,
        `Заявка на группу: ${group.name}\n` +
        `От пользователя: ${group.Requester.username || group.Requester.firstName}\n` +
        `Дата создания: ${group.createdAt.toLocaleString()}`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Одобрить', callback_data: `approve_group_${group.id}` },
                { text: '❌ Отклонить', callback_data: `reject_group_${group.id}` }
              ],
              [{ text: 'Назад', callback_data: 'pending_groups' }]
            ]
          }
        }
      );
    } catch (error) {
      console.error('Error showing group details:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке информации о заявке.');
    }
  }

  async approveGroup(chatId, pendingGroupId) {
    const transaction = await sequelize.transaction();
    try {
      const pendingGroup = await PendingGroup.findByPk(pendingGroupId, {
        include: [{ model: User, as: 'Requester' }],
        transaction
      });

      const existingGroup = await Group.findOne({
        where: sequelize.where(
          sequelize.fn('LOWER', sequelize.col('name')),
          sequelize.fn('LOWER', pendingGroup.name)
        ),
        transaction
      });

      if (existingGroup) {
        await transaction.rollback();
        return await this.bot.sendMessage(chatId, `Группа с названием "${pendingGroup.name}" уже существует. Отклоните эту заявку.`);
      }

      const group = await Group.create({
        name: pendingGroup.name,
        description: `Создана пользователем ${pendingGroup.Requester.username || pendingGroup.Requester.firstName}`
      }, { transaction });

      await pendingGroup.update({
        status: 'approved',
        approvedGroupId: group.id
      }, { transaction });

      await UserGroup.create({
        userId: pendingGroup.requestedById,
        groupId: group.id,
        roleInGroup: 'member'
      }, { transaction });

      await transaction.commit();

      await this.bot.sendMessage(pendingGroup.Requester.telegramId, `Ваша заявка на группу "${group.name}" была одобрена!`);
      await this.bot.sendMessage(chatId, `Группа "${group.name}" успешно создана.`);
    } catch (error) {
      await transaction.rollback();
      console.error('Error approving group:', error);
      await this.bot.sendMessage(chatId, 'Произошла ошибка при создании группы.');
    }
  }

  async rejectGroup(chatId, pendingGroupId) {
    try {
      const pendingGroup = await PendingGroup.findByPk(pendingGroupId, {
        include: [{ model: User, as: 'Requester' }]
      });

      await pendingGroup.update({ status: 'rejected' });

      await this.bot.sendMessage(pendingGroup.Requester.telegramId, `Ваша заявка на группу "${pendingGroup.name}" была отклонена.`);
      await this.bot.sendMessage(chatId, `Заявка на группу "${pendingGroup.name}" отклонена.`);
    } catch (error) {
      console.error('Error rejecting group:', error);
      await this.bot.sendMessage(chatId, 'Произошла ошибка при отклонении заявки.');
    }
  }

  async showAllGroups(chatId) {
    try {
      const groups = await Group.findAll();

      if (groups.length === 0) {
        return await this.bot.sendMessage(chatId, 'Нет созданных групп.');
      }

      const keyboard = groups.map(group => [{
        text: group.name,
        callback_data: `manage_group_${group.id}`
      }]);

      await this.bot.sendMessage(chatId, 'Все группы:', {
        reply_markup: { inline_keyboard: keyboard }
      });
    } catch (error) {
      console.error('Error showing all groups:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке списка групп.');
    }
  }

  async showGroupManagement(chatId, groupId) {
    try {
      const group = await Group.findByPk(groupId);

      if (!group) {
        return await this.bot.sendMessage(chatId, 'Группа не найдена.');
      }

      await this.bot.sendMessage(
        chatId,
        `Управление группой: ${group.name}\nОписание: ${group.description || 'нет описания'}`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✏️ Изменить', callback_data: `edit_group_${group.id}` },
                { text: '🗑️ Удалить', callback_data: `delete_group_${group.id}` }
              ],
              [
                { text: '➕ Назначить куратора', callback_data: `assign_curator_${group.id}` }
              ],
              [{ text: 'Назад', callback_data: 'manage_groups' }]
            ]
          }
        }
      );
    } catch (error) {
      console.error('Error showing group management:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке информации о группе.');
    }
  }
/////
  async promptAssignCurator(chatId, groupId) {
    this.userStates[chatId] = `assign_curator_${groupId}`;
    await this.bot.sendMessage(
      chatId,
      'Перешлите любое сообщение от пользователя, которого хотите назначить куратором:',
      { reply_markup: { remove_keyboard: true } }
    );
  }

  async handleForwardedMessage(chatId, message) {
    try {
      if (!message.forward_from) {
        delete this.userStates[chatId];
        return await this.bot.sendMessage(
          chatId, 
          '❌ Это не пересланное сообщение. Пожалуйста, перешлите сообщение от нужного пользователя.'
        );
      }

      const tgUser = message.forward_from;
      const groupId = this.userStates[chatId]?.split('_')[2];

      if (!groupId) {
        delete this.userStates[chatId];
        return await this.bot.sendMessage(chatId, '❌ Ошибка: группа не найдена.');
      }

      // Проверяем существование группы
      const group = await Group.findByPk(groupId);
      if (!group) {
        delete this.userStates[chatId];
        return await this.bot.sendMessage(chatId, '❌ Группа не найдена.');
      }

      // Создаем/обновляем пользователя в БД
      const [user, created] = await User.findOrCreate({
        where: { telegramId: String(tgUser.id) },
        defaults: {
          username: tgUser.username,
          firstName: tgUser.first_name || 'Пользователь',
          lastName: tgUser.last_name || '',
          role: 'curator'
        }
      });

      // Если пользователь уже существовал, обновляем его роль
      if (!created && user.role !== 'curator') {
        await user.update({ role: 'curator' });
      }

      // Назначаем куратором группы
      await UserGroup.upsert({
        userId: user.id,
        groupId: groupId,
        roleInGroup: 'curator'
      });

      // Отправляем подтверждение
      await this.bot.sendMessage(
        chatId,
        `✅ Пользователь ${user.firstName} ${user.lastName} ` +
        `(@${user.username || 'нет юзернейма'}) назначен куратором группы "${group.name}"!`
      );

      // Пытаемся уведомить пользователя
      try {
        await this.bot.sendMessage(
          tgUser.id,
          `🎉 Вас назначили куратором группы "${group.name}"!`
        );
      } catch (e) {
        console.log('Не удалось уведомить пользователя:', e.message);
      }

      delete this.userStates[chatId];
    } catch (error) {
      console.error('Ошибка при обработке пересланного сообщения:', error);
      await this.bot.sendMessage(
        chatId,
        '❌ Произошла ошибка при назначении куратора. Попробуйте позже.'
      );
      delete this.userStates[chatId];
    }
  }


  async promptEditGroupName(chatId, groupId) {
    this.userStates[chatId] = `edit_group_${groupId}`;
    await this.bot.sendMessage(chatId, 'Введите новое название группы:');
  }

  async editGroupName(chatId, groupId, newName) {
    try {
      const group = await Group.findByPk(groupId);
      if (!group) {
        delete this.userStates[chatId];
        return await this.bot.sendMessage(chatId, 'Группа не найдена.');
      }

      const existingGroup = await Group.findOne({
        where: {
          id: { [Op.ne]: groupId },
          [Op.and]: sequelize.where(
            sequelize.fn('LOWER', sequelize.col('name')),
            sequelize.fn('LOWER', newName)
          )
        }
      });

      if (existingGroup) {
        return await this.bot.sendMessage(chatId, `Группа с названием "${newName}" уже существует. Придумайте другое название.`);
      }

      await group.update({ name: newName });
      delete this.userStates[chatId];
      await this.bot.sendMessage(chatId, `Название группы изменено на "${newName}".`);
      await this.showGroupManagement(chatId, groupId);
    } catch (error) {
      console.error('Error editing group name:', error);
      await this.bot.sendMessage(chatId, 'Произошла ошибка при изменении названия группы.');
    }
  }

  async deleteGroup(chatId, groupId) {
    try {
      const group = await Group.findByPk(groupId);
      if (!group) {
        return await this.bot.sendMessage(chatId, 'Группа не найдена.');
      }

      await UserGroup.destroy({ where: { groupId } });
      await group.destroy();

      await this.bot.sendMessage(chatId, `Группа "${group.name}" удалена.`);
      await this.showAllGroups(chatId);
    } catch (error) {
      console.error('Error deleting group:', error);
      await this.bot.sendMessage(chatId, 'Произошла ошибка при удалении группы.');
    }
  }
}

module.exports = AdminService;
