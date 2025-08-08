const { User, Group, Subject, Task } = require('../models');
const { Op } = require('sequelize');

class CuratorService {
  constructor(bot, userStates) {
    this.bot = bot;
    this.userStates = userStates;
  }

  async handleCallback(chatId, data, callbackQueryId) {
    if (data === 'my_groups') {
      await this.showCuratorGroups(chatId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data === 'pending_subjects') {
      await this.showPendingSubjects(chatId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data === 'pending_tasks') {
      await this.showPendingTasks(chatId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('curator_group_')) {
      const groupId = data.split('_')[2];
      await this.showCuratorGroupMenu(chatId, groupId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('view_pending_subject_')) {
      const subjectId = data.split('_')[3];
      await this.showPendingSubjectDetails(chatId, subjectId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('approve_subject_')) {
      const subjectId = data.split('_')[2];
      await this.approveSubject(chatId, subjectId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('reject_subject_')) {
      const subjectId = data.split('_')[2];
      await this.rejectSubject(chatId, subjectId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('view_pending_task_')) {
      const taskId = data.split('_')[3];
      await this.showPendingTaskDetails(chatId, taskId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('approve_task_')) {
      const taskId = data.split('_')[2];
      await this.approveTask(chatId, taskId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('reject_task_')) {
      const taskId = data.split('_')[2];
      await this.rejectTask(chatId, taskId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('add_subject_')) {
      const groupId = data.split('_')[2];
      this.userStates[chatId] = { state: 'curator_awaiting_subject_name', groupId };
      await this.bot.sendMessage(chatId, 'Введите название предмета:', { reply_markup: { force_reply: true } });
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('add_task_')) {
      const groupId = data.split('_')[2];
      this.userStates[chatId] = { state: 'curator_awaiting_task_title', groupId };
      await this.bot.sendMessage(chatId, 'Введите название задачи:', { reply_markup: { force_reply: true } });
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }
    if (data.startsWith('select_subject_')) {
      const subjectId = data.split('_')[2];
      const state = this.userStates[chatId];
      if (state && state.state === 'awaiting_task_subject') {
        state.subjectId = subjectId;
        await this.createTask(chatId, state);
        delete this.userStates[chatId];
      }
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data === 'no_subject') {
      const state = this.userStates[chatId];
      if (state && state.state === 'awaiting_task_subject') {
        state.subjectId = null;
        await this.createTask(chatId, state);
        delete this.userStates[chatId];
      }
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }
    await this.bot.answerCallbackQuery(callbackQueryId, { text: 'Неизвестная команда.' });
  }
async createTask(chatId, taskData) {
  try {
    const user = await User.findOne({ where: { telegramId: chatId.toString() } });
    const subject = taskData.subjectId ? await Subject.findByPk(taskData.subjectId) : null;
    const group = await Group.findByPk(taskData.groupId);

    const task = await Task.create({
      title: taskData.title,
      description: taskData.description,
      deadline: taskData.deadline,
      subjectId: taskData.subjectId || null,
      userId: user.id,
      groupId: taskData.groupId,
      scope: 'group', 
      status: 'active' 
    });

    await this.bot.sendMessage(chatId, `Задача "${task.title}" успешно создана для группы "${group ? group.name : 'неизвестной'}".`);

    delete this.userStates[chatId];

    await this.showCuratorGroupMenu(chatId, taskData.groupId);
    
  } catch (error) {
    console.error('Error creating task:', error);
    await this.bot.sendMessage(chatId, 'Ошибка при создании задачи.');
  }
}

  async showMainMenu(chatId) {
    const user = await User.findOne({
      where: { telegramId: chatId.toString() },
      include: [
        {
          model: Group,
          as: 'UserGroups',
          through: { where: { roleInGroup: 'curator' } }
        }
      ]
    });

    const groupCount = user.UserGroups?.length || 0;

    const keyboard = [
      [
        {
          text: `Мои группы${groupCount ? ` (${groupCount})` : ''}`,
          callback_data: 'my_groups'
        }
      ],
      [{ text: 'Заявки на предметы', callback_data: 'pending_subjects' }],
      [{ text: 'Заявки на задачи', callback_data: 'pending_tasks' }]
    ];

    await this.bot.sendMessage(chatId, 'Главное меню куратора:', { reply_markup: { inline_keyboard: keyboard } });
  }

  async showCuratorGroups(chatId) {
    try {
      const user = await User.findOne({
        where: { telegramId: chatId.toString() },
        include: [
          {
            model: Group,
            as: 'UserGroups',
            through: { where: { roleInGroup: 'curator' } }
          }
        ]
      });

      if (!user.UserGroups || user.UserGroups.length === 0) {
        return await this.bot.sendMessage(chatId, 'Вы не являетесь куратором ни одной группы.');
      }

      const keyboard = user.UserGroups.map(group => [
        { text: group.name, callback_data: `curator_group_${group.id}` }
      ]);

      await this.bot.sendMessage(chatId, 'Ваши группы:', { reply_markup: { inline_keyboard: keyboard } });
    } catch (error) {
      console.error('Error showing curator groups:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке ваших групп.');
    }
  }

  async showCuratorGroupMenu(chatId, groupId) {
    const keyboard = [
      [{ text: 'Добавить предмет', callback_data: `add_subject_${groupId}` }],
      [{ text: 'Добавить задачу', callback_data: `add_task_${groupId}` }],
      [{ text: 'Назад', callback_data: 'my_groups' }]
    ];

    await this.bot.sendMessage(chatId, 'Выберите действие:', { reply_markup: { inline_keyboard: keyboard } });
  }

  async showPendingSubjects(chatId) {
    try {
      const user = await User.findOne({
        where: { telegramId: chatId.toString() },
        include: [
          {
            model: Group,
            as: 'UserGroups',
            through: { where: { roleInGroup: 'curator' } }
          }
        ]
      });

      const groupIds = user.UserGroups.map(g => g.id);

      const pendingSubjects = await Subject.findAll({
        where: {
          groupId: { [Op.in]: groupIds },
          status: 'pending',
          isCommon: false
        },
        include: [
          { model: Group, as: 'group' },
          { model: User, as: 'user' }
        ]
      });

      if (pendingSubjects.length === 0) {
        return await this.bot.sendMessage(chatId, 'Нет предметов на рассмотрении.');
      }

      const keyboard = pendingSubjects.map(subject => [
        {
          text: `${subject.name} (${subject.group.name})`,
          callback_data: `view_pending_subject_${subject.id}`
        }
      ]);

      await this.bot.sendMessage(chatId, 'Предметы на рассмотрении:', { reply_markup: { inline_keyboard: keyboard } });
    } catch (error) {
      console.error('Error showing pending subjects:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке предметов.');
    }
  }

  async showPendingSubjectDetails(chatId, subjectId) {
    try {
      const subject = await Subject.findByPk(subjectId, {
        include: [
          { model: Group, as: 'group' },
          { model: User, as: 'user' }
        ]
      });

      if (!subject) {
        return await this.bot.sendMessage(chatId, 'Предмет не найден.');
      }

      await this.bot.sendMessage(
        chatId,
        `Предмет: ${subject.name}\n` +
          `Группа: ${subject.group.name}\n` +
          `От пользователя: ${subject.user.username || subject.user.firstName}\n` +
          `Дата создания: ${subject.createdAt.toLocaleString()}`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Одобрить', callback_data: `approve_subject_${subject.id}` },
                { text: '❌ Отклонить', callback_data: `reject_subject_${subject.id}` }
              ],
              [{ text: 'Назад', callback_data: 'pending_subjects' }]
            ]
          }
        }
      );
    } catch (error) {
      console.error('Error showing subject details:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке предмета.');
    }
  }

  async approveSubject(chatId, subjectId) {
    try {
      const subject = await Subject.findByPk(subjectId, {
        include: [
          { model: User, as: 'user' },
          { model: Group, as: 'group' }
        ]
      });

      if (!subject) {
        await this.bot.sendMessage(chatId, 'Предмет не найден.');
        return;
      }

      await subject.update({ status: 'active' });

      await this.bot.sendMessage(subject.user.telegramId, `Ваш предмет "${subject.name}" в группе "${subject.group.name}" был одобрен!`);

      await this.bot.sendMessage(chatId, `Предмет "${subject.name}" одобрен.`);
    } catch (error) {
      console.error('Error approving subject:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при одобрении предмета.');
    }
  }

  async rejectSubject(chatId, subjectId) {
    try {
      const subject = await Subject.findByPk(subjectId, {
        include: [
          { model: User, as: 'user' },
          { model: Group, as: 'group' }
        ]
      });

      if (!subject) {
        await this.bot.sendMessage(chatId, 'Предмет не найден.');
        return;
      }

      await subject.update({ status: 'rejected' });

      await this.bot.sendMessage(subject.user.telegramId, `Ваш предмет "${subject.name}" в группе "${subject.group.name}" был отклонен.`);

      await this.bot.sendMessage(chatId, `Предмет "${subject.name}" отклонен.`);
    } catch (error) {
      console.error('Error rejecting subject:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при отклонении предмета.');
    }
  }

  async showPendingTasks(chatId) {
    try {
      const user = await User.findOne({
        where: { telegramId: chatId.toString() },
        include: [
          {
            model: Group,
            as: 'UserGroups',
            through: { where: { roleInGroup: 'curator' } }
          }
        ]
      });

      const groupIds = user.UserGroups.map(g => g.id);

      const pendingTasks = await Task.findAll({
        where: {
          groupId: { [Op.in]: groupIds },
          status: 'pending',
          scope: 'group'
        },
        include: [
          { model: Group, as: 'group' },
          { model: User, as: 'user' }
        ]
      });

      if (pendingTasks.length === 0) {
        return await this.bot.sendMessage(chatId, 'Нет заявок на задачи.');
      }

      const keyboard = pendingTasks.map(task => [
        {
          text: `${task.title} (${task.group.name})`,
          callback_data: `view_pending_task_${task.id}`
        }
      ]);

      await this.bot.sendMessage(chatId, 'Заявки на задачи:', { reply_markup: { inline_keyboard: keyboard } });
    } catch (error) {
      console.error('Error showing pending tasks:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке заявок на задачи.');
    }
  }

  async showPendingTaskDetails(chatId, taskId) {
    try {
      const task = await Task.findByPk(taskId, {
        include: [
          { model: Group, as: 'group' },
          { model: User, as: 'user' }
        ]
      });

      if (!task) {
        return await this.bot.sendMessage(chatId, 'Задача не найдена.');
      }

      await this.bot.sendMessage(
        chatId,
        `Задача: ${task.title}\n` +
          `Группа: ${task.group.name}\n` +
          `От пользователя: ${task.user.username || task.user.firstName}\n` +
          `Дата создания: ${task.createdAt.toLocaleString()}`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Одобрить', callback_data: `approve_task_${task.id}` },
                { text: '❌ Отклонить', callback_data: `reject_task_${task.id}` }
              ],
              [{ text: 'Назад', callback_data: 'pending_tasks' }]
            ]
          }
        }
      );
    } catch (error) {
      console.error('Error showing task details:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке задачи.');
    }
  }

async approveTask(chatId, taskId) {
  try {
    const task = await Task.findByPk(taskId, {
      include: [
        { model: User, as: 'user' },
        { model: Group, as: 'group' }
      ]
    });

    if (!task) {
      return await this.bot.sendMessage(chatId, 'Задача не найдена.');
    }

    await task.update({ status: 'active' });

    if (task.user && task.user.telegramId) {
      await this.bot.sendMessage(
        task.user.telegramId,
        `Ваша задача "${task.title}" в группе "${task.group ? task.group.name : 'неизвестной'}" была одобрена!`
      );
    }

    await this.bot.sendMessage(chatId, `Задача "${task.title}" одобрена.`);
  } catch (error) {
    console.error('Error approving task:', error);
    await this.bot.sendMessage(chatId, 'Ошибка при одобрении задачи.');
  }
}

async rejectTask(chatId, taskId) {
  try {
    const task = await Task.findByPk(taskId, {
      include: [
        { model: User, as: 'user' },
        { model: Group, as: 'group' }
      ]
    });

    if (!task) {
      return await this.bot.sendMessage(chatId, 'Задача не найдена.');
    }

    // Удаляем задачу вместо изменения статуса
    await task.destroy();

    if (task.user && task.user.telegramId) {
      await this.bot.sendMessage(
        task.user.telegramId,
        `Ваша задача "${task.title}" в группе "${task.group ? task.group.name : 'неизвестной'}" была отклонена и удалена.`
      );
    }

    await this.bot.sendMessage(chatId, `Задача "${task.title}" отклонена и удалена.`);
    await this.showPendingTasks(chatId); // Обновляем список задач
  } catch (error) {
    console.error('Error rejecting task:', error);
    await this.bot.sendMessage(chatId, 'Ошибка при отклонении задачи.');
  }
}

  async processSubjectCreation(chatId, text) {
    const state = this.userStates[chatId];
    if (!state || state.state !== 'curator_awaiting_subject_name') return;

    try {
      const user = await User.findOne({ where: { telegramId: chatId.toString() } });

      await Subject.create({
        name: text,
        groupId: state.groupId,
        userId: user.id,
        status: 'active',
        isCommon: false
      });

      delete this.userStates[chatId];
      await this.bot.sendMessage(chatId, `Предмет "${text}" успешно добавлен!`);

      if (state.groupId) {
        await this.showCuratorGroupMenu(chatId, state.groupId);
      } else {
        await this.showMainMenu(chatId);
      }
    } catch (error) {
      console.error('Error creating subject:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при создании предмета.');
    }
  }

  async processTaskCreation(chatId, text) {
    const state = this.userStates[chatId];
    if (!state) return;

    if (state.state === 'curator_awaiting_task_title') {
      state.title = text;
      state.state = 'awaiting_task_description';
      await this.bot.sendMessage(chatId, 'Введите описание задачи (или "Пропустить"):', {
        reply_markup: {
          keyboard: [[{ text: 'Пропустить' }]],
          one_time_keyboard: true,
          resize_keyboard: true
        }
      });
      return;
    }

    if (state.state === 'awaiting_task_description') {
      state.description = text === 'Пропустить' ? null : text;
      state.state = 'awaiting_task_deadline';
      await this.bot.sendMessage(chatId, 'Введите дедлайн задачи в формате ДД.ММ.ГГГГ:', {
        reply_markup: { force_reply: true }
      });
      return;
    }

    if (state.state === 'awaiting_task_deadline') {
      const deadline = this.parseDate(text);
      if (!deadline) {
        return await this.bot.sendMessage(chatId, 'Неверный формат даты. Введите в формате ДД.ММ.ГГГГ:');
      }
      state.deadline = deadline;
      state.state = 'awaiting_task_subject';

      let whereCondition = {};
      if (state.groupId) {
        whereCondition = {
          [Op.or]: [{ groupId: state.groupId }, { groupId: null }],
          status: 'active'
        };
      } else {
        whereCondition = { groupId: null, status: 'active' };
      }

      const subjects = await Subject.findAll({ where: whereCondition });

      if (subjects.length === 0) {
        state.subjectId = null;
        await this.createTask(chatId, state);
        const groupName = state.groupId ? `для группы ${state.groupId}` : '';
        await this.bot.sendMessage(chatId, `Задача "${state.title}" (${state.description || 'без описания'}) с дедлайном ${text} успешно создана ${groupName}`);
        delete this.userStates[chatId];
        return;
      }

      const keyboard = subjects.map((subj) => [
        { text: subj.name, callback_data: `select_subject_${subj.id}` }
      ]);
      keyboard.push([{ text: 'Без предмета', callback_data: 'no_subject' }]);

      await this.bot.sendMessage(chatId, 'Выберите предмет для задачи:', {
        reply_markup: { inline_keyboard: keyboard }
      });
    }
  }

  parseDate(dateString) {
    const parts = dateString.split('.');
    if (parts.length !== 3) return null;

    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const year = parseInt(parts[2], 10);
    const date = new Date(year, month, day);
    if (isNaN(date.getTime())) return null;

    return date;
  }
}

module.exports = CuratorService;
