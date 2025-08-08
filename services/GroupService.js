const { Group, Subject, Task, User, sequelize } = require('../models');
const { Op } = require('sequelize');

class GroupService {
  constructor(bot, userStates) {
    this.bot = bot;
    this.userStates = userStates;
  }

  async showGroupMenu(chatId, groupId, role) {
    const keyboard = [
      [{ text: '📚 Предметы', callback_data: `group_subjects_${groupId}` }],
      [{ text: '📝 Задачи', callback_data: `group_tasks_${groupId}` }]
    ];

    if (role === 'curator' || role === 'admin') {
      keyboard.push([{ text: '⚙️ Управление группой', callback_data: `manage_group_${groupId}` }]);
    }

    await this.bot.sendMessage(chatId, 'Меню группы:', {
      reply_markup: { inline_keyboard: keyboard }
    });
  }

  async showSubjects(chatId, groupId, userId) {
    try {
      const [group, userSubjects] = await Promise.all([
        Group.findByPk(groupId),
        Subject.findAll({
          where: {
            groupId,
            [Op.or]: [
              { status: 'active' },
              { userId, isPersonal: true }
            ]
          }
        })
      ]);

      if (!group) {
        return await this.bot.sendMessage(chatId, 'Группа не найдена.');
      }

      const keyboard = userSubjects.map(subject => [{
        text: `${subject.name}${subject.isPersonal ? ' (личный)' : ''}`,
        callback_data: `subject_${subject.id}`
      }]);

      keyboard.push([{ text: '➕ Добавить предмет', callback_data: `add_subject_${groupId}` }]);

      await this.bot.sendMessage(chatId, 'Предметы группы:', {
        reply_markup: { inline_keyboard: keyboard }
      });
    } catch (error) {
      console.error('Error showing subjects:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке предметов.');
    }
  }

  async showSubjectTasks(chatId, subjectId, userId) {
    try {
      const subject = await Subject.findByPk(subjectId, {
        include: [{
          model: Task,
          where: {
            [Op.or]: [
              { scope: 'group' },
              { userId }
            ]
          },
          order: [['deadline', 'ASC']]
        }]
      });

      if (!subject) {
        return await this.bot.sendMessage(chatId, 'Предмет не найден.');
      }

      if (subject.tasks.length === 0) {
        return await this.bot.sendMessage(chatId, 'Нет задач по этому предмету.');
      }

      const taskList = subject.tasks.map(task => 
        `📌 ${task.title}\n` +
        `⏰ ${task.deadline.toLocaleString()}\n` +
        `Статус: ${this.getStatusText(task.status)}\n` +
        `------------------`
      ).join('\n');

      const keyboard = [
        ...subject.tasks.map(task => [{
          text: `${task.title} (${this.getStatusText(task.status)})`,
          callback_data: `task_${task.id}`
        }]),
        [{ text: '➕ Добавить задачу', callback_data: `add_task_${subjectId}` }]
      ];

      await this.bot.sendMessage(chatId, `Задачи по предмету "${subject.name}":\n\n${taskList}`, {
        reply_markup: { inline_keyboard: keyboard }
      });
    } catch (error) {
      console.error('Error showing subject tasks:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке задач.');
    }
  }

  async handleAddSubject(chatId, groupId) {
    this.userStates[chatId] = {
      state: 'awaiting_subject_name',
      groupId
    };
    await this.bot.sendMessage(chatId, 'Введите название нового предмета:', {
      reply_markup: { force_reply: true }
    });
  }

  async processSubjectName(chatId, subjectName) {
    try {
      const userState = this.userStates[chatId];
      if (!userState || userState.state !== 'awaiting_subject_name') return;

      const user = await User.findOne({ where: { telegramId: chatId.toString() } });
      const group = await Group.findByPk(userState.groupId);

      // Проверка на существующий предмет
      const existingSubject = await Subject.findOne({
        where: {
          groupId: userState.groupId,
          name: { [Op.iLike]: subjectName }
        }
      });

      if (existingSubject) {
        delete this.userStates[chatId];
        return await this.bot.sendMessage(
          chatId,
          `Предмет с названием "${subjectName}" уже существует в этой группе.`
        );
      }

      await Subject.create({
        name: subjectName,
        groupId: userState.groupId,
        userId: user.id,
        isPersonal: false,
        status: 'pending'
      });

      delete this.userStates[chatId];
      await this.bot.sendMessage(
        chatId,
        `Заявка на добавление предмета "${subjectName}" отправлена куратору группы "${group.name}".`
      );

      // Уведомляем кураторов группы
      const curators = await User.findAll({
        include: [{
          model: Group,
          as: 'UserGroups',
          through: { where: { roleInGroup: 'curator', groupId: userState.groupId } }
        }]
      });

      for (const curator of curators) {
        await this.bot.sendMessage(
          curator.telegramId,
          `Новая заявка на предмет: ${subjectName}\n` +
          `Группа: ${group.name}\n` +
          `От пользователя: @${user.username || user.firstName}`
        );
      }
    } catch (error) {
      console.error('Error adding subject:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при добавлении предмета.');
    }
  }

  async handleAddTask(chatId, subjectId) {
    this.userStates[chatId] = {
      state: 'awaiting_task_title',
      subjectId
    };
    await this.bot.sendMessage(chatId, 'Введите название задачи:', {
      reply_markup: { force_reply: true }
    });
  }

  async processTaskTitle(chatId, title) {
    try {
      const userState = this.userStates[chatId];
      if (!userState || userState.state !== 'awaiting_task_title') return;

      userState.title = title;
      userState.state = 'awaiting_task_description';
      
      await this.bot.sendMessage(chatId, 'Введите описание задачи (или нажмите "Пропустить"):', {
        reply_markup: {
          force_reply: true,
          keyboard: [[{ text: 'Пропустить' }]],
          one_time_keyboard: true
        }
      });
    } catch (error) {
      console.error('Error processing task title:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при создании задачи.');
    }
  }

  async processTaskDescription(chatId, description) {
    try {
      const userState = this.userStates[chatId];
      if (!userState || userState.state !== 'awaiting_task_description') return;

      if (description !== 'Пропустить') {
        userState.description = description;
      }

      userState.state = 'awaiting_task_deadline';
      
      await this.bot.sendMessage(chatId, 'Введите дедлайн задачи в формате ДД.ММ.ГГГГ:', {
        reply_markup: { force_reply: true }
      });
    } catch (error) {
      console.error('Error processing task description:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при создании задачи.');
    }
  }

  async processTaskDeadline(chatId, deadlineText) {
    try {
      const userState = this.userStates[chatId];
      if (!userState || userState.state !== 'awaiting_task_deadline') return;

      const deadline = this.parseDate(deadlineText);
      if (!deadline) {
        return await this.bot.sendMessage(chatId, 'Неверный формат даты. Введите в формате ДД.ММ.ГГГГ:');
      }

      const user = await User.findOne({ where: { telegramId: chatId.toString() } });
      const subject = await Subject.findByPk(userState.subjectId);
      
      await Task.create({
        title: userState.title,
        description: userState.description,
        deadline,
        subjectId: userState.subjectId,
        userId: user.id,
        groupId: subject.groupId,
        scope: subject.isPersonal ? 'personal' : 'group'
      });

      delete this.userStates[chatId];
      await this.bot.sendMessage(chatId, `Задача "${userState.title}" успешно добавлена!`);
    } catch (error) {
      console.error('Error processing task deadline:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при создании задачи.');
    }
  }

  async showTaskDetails(chatId, taskId) {
    try {
      const task = await Task.findByPk(taskId, {
        include: [Subject, User]
      });

      if (!task) {
        return await this.bot.sendMessage(chatId, 'Задача не найдена.');
      }

      const message = `📌 ${task.title}\n\n` +
        `📝 Описание: ${task.description || 'нет описания'}\n` +
        `⏰ Дедлайн: ${task.deadline.toLocaleString()}\n` +
        `📚 Предмет: ${task.subject.name}\n` +
        `👤 Автор: ${task.user.username || task.user.firstName}\n` +
        `Статус: ${this.getStatusText(task.status)}`;

      const keyboard = [
        [{ text: '✅ Отметить выполненной', callback_data: `complete_task_${task.id}` }],
        [{ text: 'Назад', callback_data: `subject_${task.subjectId}` }]
      ];

      await this.bot.sendMessage(chatId, message, {
        reply_markup: { inline_keyboard: keyboard }
      });
    } catch (error) {
      console.error('Error showing task details:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при загрузке задачи.');
    }
  }

  async completeTask(chatId, taskId) {
    try {
      const task = await Task.findByPk(taskId);
      
      if (!task) {
        return await this.bot.sendMessage(chatId, 'Задача не найдена.');
      }

      await task.update({ status: 'completed' });
      await this.bot.sendMessage(chatId, `Задача "${task.title}" отмечена как выполненная!`);
    } catch (error) {
      console.error('Error completing task:', error);
      await this.bot.sendMessage(chatId, 'Ошибка при обновлении задачи.');
    }
  }

  getStatusText(status) {
    const statusMap = {
      pending: '⏳ Ожидает',
      in_progress: '🔄 В процессе',
      completed: '✅ Выполнена'
    };
    return statusMap[status] || status;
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

module.exports = GroupService;