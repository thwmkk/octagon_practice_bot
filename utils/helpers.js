const { createCanvas } = require('canvas');

async function createTaskImage(tasks) {
  const canvas = createCanvas(800, 200 + tasks.length * 100);
  const ctx = canvas.getContext('2d');
  
  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  // Header
  ctx.fillStyle = '#333333';
  ctx.font = '24px Arial';
  ctx.fillText('Список задач', 50, 50);
  
  // Tasks
  ctx.font = '16px Arial';
  let y = 100;
  
  tasks.forEach((task, index) => {
    ctx.fillStyle = '#000000';
    ctx.fillText(`${index + 1}. ${task.title}`, 50, y);
    ctx.fillText(`Дедлайн: ${task.deadline.toLocaleDateString()}`, 50, y + 25);
    ctx.fillText(`Статус: ${task.status}`, 50, y + 50);
    y += 100;
  });
  
  return canvas.toBuffer('image/png');
}

module.exports = {
  createTaskImage
};