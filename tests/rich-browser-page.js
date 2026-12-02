window.SillyTavern = {
    getContext: () => ({ name1: '旅人', characters, characterId: this_chid, messageFormatting }),
};
characters = [{ ...fixture.card.data, data: fixture.card.data }];
name2 = fixture.card.data.name;
addShowdownPatch(showdown);
addDOMPurifyHooks();
reloadMarkdownProcessor();

document.querySelector('#firstmessage_textarea').value = fixture.card.data.first_mes;
document.querySelector('[name="alternate_greetings"]').value = fixture.card.data.alternate_greetings[0];
const opening = getFirstMessage();
const reply = { name: name2, mes: fixture.modelReply, is_user: false, is_system: false, extra: {} };
chat = [opening, reply];
for (const [id, message] of chat.entries()) {
    const element = document.querySelector('#message_template > .mes').cloneNode(true);
    element.setAttribute('mesid', String(id));
    element.setAttribute('is_user', 'false');
    element.setAttribute('is_system', 'false');
    element.querySelector('.name_text').textContent = message.name;
    element.querySelector('.mes_text').innerHTML = getMessageTextHTML(message, { messageId: id });
    document.querySelector('#chat').append(element);
}
