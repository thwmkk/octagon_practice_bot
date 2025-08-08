const { User, Group, Task, PendingGroup, Subject, sequelize } = require('../models');
const { Op } = require('sequelize');

class StudentService {
  constructor(bot, userStates) {
    this.bot = bot;
    this.userStates = userStates;
  }

  async handleCallback(chatId, data, callbackQueryId) {
    if (data === 'all_groups') {
      await this.showAllGroupsList(chatId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data === 'add_group') {
      await this.handleAddGroup(chatId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('group_info_')) { 
      const groupId = data.split('_')[2];
      await this.showGroupTasksMenu(chatId, groupId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('view_tasks_')) {
      const groupId = data.split('_')[2];
      await this.showGroupTasks(chatId, groupId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.startsWith('add_task_')) {
      const groupId = data.split('_')[2];
      await this.promptAddTask(chatId, groupId);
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

    if (data.startsWith('add_subject_')) {
      const groupId = data.split('_')[2];
      this.userStates[chatId] = {
        state: 'awaiting_subject_name',
        groupId
      };
      await this.bot.sendMessage(chatId, 'Введите название предмета:', {
        reply_markup: { force_reply: true }
      });
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    if (data.endsWith('_complete')) {
      const taskId = data.split('_')[0];
      await this.completeTask(chatId, taskId);
      await this.bot.answerCallbackQuery(callbackQueryId);
      return;
    }

    await this.bot.answerCallbackQuery(callbackQueryId, { text: 'Неизвестная команда.' });
  }

  async showGroupTasksMenu(chatId, groupId) {
    const keyboard = [
      [{ text: '📝 Просмотреть задачи', callback_data: `view_tasks_${groupId}` }],
      [{ text: '➕ Добавить задачу', callback_data: `add_task_${groupId}` }],
      [{ text: '📚 Добавить предмет', callback_data: `add_subject_${groupId}` }],
      [{ text: '🔙 Назад', callback_data: 'all_groups' }]
    ];

    await this.bot.sendMessage(chatId, 'Выберите действие:', {
      reply_markup: { inline_keyboard: keyboard }
    });
  }

  async showGroupTasks(chatId, groupId) {
    try {
      const user = await User.findOne({ where: { telegramId: chatId.toString() } });
      const tasks = await Task.findAll({
        where: {
          groupId,
          [Op.or]: [
            { scope: 'group', status: { [Op.and]: [{ [Op.ne]: 'pending' }, { [Op.ne]: 'completed' }, { [Op.ne]: 'rejected' }] } },
            { userId: user.id, scope: 'personal', status: { [Op.or]: [{ [Op.ne]: 'completed' }, null] } }
          ]
        },
        include: [{ model: Subject, as: 'subject' }],
        order: [['deadline', 'ASC']]
      });

      if (tasks.length === 0) {
        return await this.bot.sendMessage(chatId, 'Нет активных задач в этой группе.');
      }

      for (const task of tasks) {
        const taskText =
          `📌 ${task.title}\n` +
          `⏰ Дедлайн: ${task.deadline.toLocaleString()}\n` +
          (task.subject ? `📚 Предмет: ${task.subject.name}\n` : '') +
          `Тип: ${task.scope === 'group' ? 'Общая' : 'Личная'}`;

        await this.bot.sendMessage(chatId, taskText, {
          reply_markup: {
            inline_keyboard: [
              [{ text: '✅ Отметить как выполненную', callback_data: `complete_${task.id}_${groupId}` }]
            ]
          }
        });
      }
    } catch (error) {
      console.error('Error showing group tasks:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке задач.');
    }
  }

  async completeTask(chatId, taskId, groupId) {
    try {
      const task = await Task.findByPk(taskId);
      if (!task) {
        return await this.bot.sendMessage(chatId, 'Задача не найдена.');
      }

      const user = await User.findOne({ where: { telegramId: chatId.toString() } });

      if (task.scope === 'personal' && task.userId !== user.id) {
        return await this.bot.sendMessage(chatId, 'Вы не можете отметить чужую личную задачу как выполненную.');
      }

      await task.update({ status: 'completed' });
      await this.bot.sendMessage(chatId, 'Задача отмечена как выполненная!');

      await this.showGroupTasks(chatId, groupId);
    } catch (error) {
      console.error('Error completing task:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при отметке задачи как выполненной.');
    }
  }

  async promptAddTask(chatId, groupId) {
    await this.bot.sendMessage(chatId, 'Выберите тип задачи:', {
      reply_markup: {
        keyboard: [
          [{ text: 'Создать личную задачу' }, { text: 'Создать общую задачу' }],
          [{ text: 'Отмена' }]
        ],
        one_time_keyboard: true,
        resize_keyboard: true
      }
    });

    this.userStates[chatId] = {
      state: 'awaiting_task_type',
      groupId
    };
  }

  async processTaskType(chatId, text) {
    const state = this.userStates[chatId];
    if (!state || state.state !== 'awaiting_task_type') return;

    if (text === 'Создать личную задачу') {
      state.isPersonal = true;
      state.state = 'awaiting_task_title';
      await this.bot.sendMessage(chatId, 'Введите название личной задачи:', { 
        reply_markup: { force_reply: true } 
      });
    } else if (text === 'Создать общую задачу') {
      state.isPersonal = false;
      state.state = 'awaiting_task_title';
      await this.bot.sendMessage(chatId, 'Введите название общей задачи:', { 
        reply_markup: { force_reply: true } 
      });
    } else if (text === 'Отмена') {
      delete this.userStates[chatId];
      await this.showGroupTasksMenu(chatId, state.groupId);
    }
  }

  async processTaskDetails(chatId, text) {
    const state = this.userStates[chatId];
    if (!state) return;

    if (state.state === 'awaiting_task_title') {
      state.title = text;
      state.state = 'awaiting_task_description';
      await this.bot.sendMessage(chatId, 'Введите описание задачи (или нажмите "Пропустить"):', {
        reply_markup: {
          keyboard: [[{ text: 'Пропустить' }]],
          one_time_keyboard: true,
          resize_keyboard: true
        }
      });
    } else if (state.state === 'awaiting_task_description') {
      state.description = text === 'Пропустить' ? null : text;
      state.state = 'awaiting_task_deadline';
      await this.bot.sendMessage(chatId, 'Введите дедлайн задачи в формате ДД.ММ.ГГГГ:', { 
        reply_markup: { force_reply: true } 
      });
    } else if (state.state === 'awaiting_task_deadline') {
      const deadline = this.parseDate(text);
      if (!deadline) {
        return await this.bot.sendMessage(chatId, 'Неверный формат даты. Введите в формате ДД.ММ.ГГГГ:');
      }
      state.deadline = deadline;
      state.state = 'awaiting_task_subject';

      const subjects = await Subject.findAll({
        where: {
          [Op.or]: [
            { groupId: state.groupId, status: 'active' },
            { isCommon: true, status: 'active' }
          ]
        }
      });

      const keyboard = [];
      
      if (subjects.length > 0) {
        keyboard.push(...subjects.map(subj => [{
          text: subj.name,
          callback_data: `select_subject_${subj.id}`
        }]));
      }
      
      keyboard.push([{ text: 'Без предмета', callback_data: 'no_subject' }]);

      await this.bot.sendMessage(chatId, 'Выберите предмет для задачи:', {
        reply_markup: { inline_keyboard: keyboard }
      });
    }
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
        scope: taskData.isPersonal ? 'personal' : 'group',
        status: taskData.isPersonal ? 'active' : 'pending'
      });

      let message = `✅ Задача успешно ${taskData.isPersonal ? 'добавлена' : 'отправлена на рассмотрение'}!\n\n`;
      message += `📌 Название: ${taskData.title}\n`;
      message += `⏰ Дедлайн: ${taskData.deadline.toLocaleString()}\n`;
      message += subject ? `📚 Предмет: ${subject.name}\n` : '📚 Предмет: не указан\n';
      message += `Тип: ${taskData.isPersonal ? 'Личная' : 'Общая'}\n`;

      if (!taskData.isPersonal) {
        message += '\nЗадача отправлена куратору на рассмотрение.';

        const curators = await User.findAll({
          include: [{
            model: Group,
            as: 'UserGroups',
            through: { where: { roleInGroup: 'curator', groupId: taskData.groupId } }
          }]
        });

        for (const curator of curators) {
          await this.bot.sendMessage(
            curator.telegramId,
            `Новая задача на рассмотрение:\n` +
            `Название: ${taskData.title}\n` +
            `Группа: ${group ? group.name : taskData.groupId}\n` +
            `От: ${user.username || user.firstName || 'без имени'}`
          );
        }
      }

      await this.bot.sendMessage(chatId, message);
      delete this.userStates[chatId];
      await this.showGroupTasksMenu(chatId, taskData.groupId);
    } catch (error) {
      console.error('Error creating task:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при создании задачи.');
    }
  }

  async processSubjectName(chatId, text) {
    const state = this.userStates[chatId];
    if (!state || state.state !== 'awaiting_subject_name') return;

    try {
      const user = await User.findOne({ where: { telegramId: chatId.toString() } });
      const group = await Group.findByPk(state.groupId);

      const existingSubject = await Subject.findOne({
        where: sequelize.where(
          sequelize.fn('LOWER', sequelize.col('name')),
          sequelize.fn('LOWER', text)
        )
      });

      if (existingSubject) {
        return await this.bot.sendMessage(chatId, `Предмет "${text}" уже существует.`);
      }

      await Subject.create({
        name: text,
        groupId: state.groupId,
        userId: user.id,
        status: 'pending',
        isCommon: false
      });

      await this.bot.sendMessage(chatId, `Заявка на предмет "${text}" отправлена куратору.`);

      const curators = await User.findAll({
        include: [{
          model: Group,
          as: 'UserGroups',
          through: {
            where: { roleInGroup: 'curator', groupId: state.groupId }
          }
        }]
      });

      for (const curator of curators) {
        await this.bot.sendMessage(
          curator.telegramId,
          `Новая заявка на предмет:\n` +
          `Название: ${text}\n` +
          `Группа: ${group.name}\n` +
          `От: ${user.username || user.firstName || 'без имени'}`
        );
      }

      delete this.userStates[chatId];
      await this.showGroupTasksMenu(chatId, state.groupId);
    } catch (error) {
      console.error('Error creating subject:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при создании предмета.');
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

  async showMainMenu(chatId) {
    const keyboard = [
      [{ text: 'Все группы', callback_data: 'all_groups' }],
      [{ text: 'Добавить группу', callback_data: 'add_group' }]
    ];

    await this.bot.sendMessage(chatId, 'Главное меню студента:', {
      reply_markup: { inline_keyboard: keyboard }
    });
  }

  async handleAddGroup(chatId) {
    this.userStates[chatId] = { state: 'awaiting_group_name' };
    await this.bot.sendMessage(chatId, 'Введите название новой группы:', {
      reply_markup: { force_reply: true }
    });
  }

  async processGroupName(chatId, groupName) {
    try {
      const user = await User.findOne({ where: { telegramId: chatId.toString() } });

      const existingGroup = await Group.findOne({
        where: sequelize.where(
          sequelize.fn('LOWER', sequelize.col('name')),
          sequelize.fn('LOWER', groupName)
        )
      });

      if (existingGroup) {
        delete this.userStates[chatId];
        return await this.bot.sendMessage(chatId, `Группа "${groupName}" уже существует.`);
      }

      const existingPending = await PendingGroup.findOne({
        where: sequelize.where(
          sequelize.fn('LOWER', sequelize.col('name')),
          sequelize.fn('LOWER', groupName)
        )
      });

      if (existingPending) {
        delete this.userStates[chatId];
        return await this.bot.sendMessage(chatId, `Заявка на группу "${groupName}" уже ожидает рассмотрения.`);
      }

      await PendingGroup.create({
        name: groupName,
        requestedById: user.id,
        status: 'pending'
      });

      delete this.userStates[chatId];
      await this.bot.sendMessage(chatId, `Заявка на группу "${groupName}" отправлена администратору.`);

      const admins = await User.findAll({ where: { role: 'admin' } });
      for (const admin of admins) {
        await this.bot.sendMessage(
          admin.telegramId,
          `Новая заявка на группу: ${groupName}\nОт: @${user.username || user.firstName}`
        );
      }
    } catch (error) {
      console.error('Error creating group request:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при создании заявки.');
    }
  }

  async showAllGroupsList(chatId) {
    try {
      const groups = await Group.findAll();

      if (groups.length === 0) {
        return await this.bot.sendMessage(chatId, 'Нет созданных групп.');
      }

      const keyboard = groups.map(group => [{
        text: group.name,
        callback_data: `group_info_${group.id}`
      }]);

      await this.bot.sendMessage(chatId, 'Все группы:', {
        reply_markup: { inline_keyboard: keyboard }
      });
    } catch (error) {
      console.error('Error showing groups list:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке групп.');
    }
  }
}

module.exports = StudentService;
