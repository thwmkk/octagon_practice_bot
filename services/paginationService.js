function getPaginationKeyboard(currentPage, totalPages, callbackPrefix) {
  const keyboard = [];
  
  // Previous button
  if (currentPage > 1) {
    keyboard.push({
      text: '◀️',
      callback_data: `${callbackPrefix}${currentPage - 1}`
    });
  }
  
  // Page numbers
  keyboard.push({
    text: `${currentPage}/${totalPages}`,
    callback_data: 'current_page'
  });
  
  // Next button
  if (currentPage < totalPages) {
    keyboard.push({
      text: '▶️',
      callback_data: `${callbackPrefix}${currentPage + 1}`
    });
  }
  
  // Additional buttons
  return [
    keyboard,
    [{ text: 'Назад', callback_data: 'main_menu' }]
  ];
}

module.exports = {
  getPaginationKeyboard
};