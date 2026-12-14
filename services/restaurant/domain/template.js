'use strict';
// Plantilla inicial "luxury": la base del plan básico, tomada del modelo Luxury (restaurante oriental/chifa).
const LUXURY = {
  categories: [
    { name: 'Entradas', dishes: [['Wantán frito', 'Crujientes, rellenos de cerdo, con salsa tamarindo', 18], ['Dim sum de cerdo', 'Cuatro piezas al vapor', 22], ['Rollitos primavera', 'Verduras y pollo', 16]] },
    { name: 'Fondos', dishes: [['Lomo saltado oriental', 'Con sillao y papas fritas', 38], ['Pollo tipakay', 'Salsa agridulce de la casa', 32], ['Tallarín saltado de pollo', 'Al wok con verduras', 29], ['Kam lu wantán', 'Cerdo y wantán fritos con salsa', 36]] },
    { name: 'Arroces', dishes: [['Arroz chaufa especial', 'Pollo, cerdo, huevo y cebolla china', 30], ['Aeropuerto', 'Chaufa con tallarín saltado', 34], ['Chaufa de mariscos', 'Mixtura del día', 38]] },
    { name: 'Bebidas', station: 'DIRECTO', dishes: [['Chicha morada (jarra)', '', 16], ['Inca Kola 500 ml', '', 6], ['Té chino', 'Caliente, de jazmín', 5], ['Limonada', 'Frozen o clásica', 8]] },
    { name: 'Postres', station: 'DIRECTO', dishes: [['Helado frito', 'Con miel de caña', 14], ['Plátano frito con miel', '', 12]] },
  ],
  tables: [[1, 2], [2, 2], [3, 4], [4, 4], [5, 4], [6, 6], [7, 6], [8, 8]],
};
const PAYMENT_METHODS = [['Efectivo', 'EFECTIVO'], ['Yape', 'YAPE'], ['Plin', 'PLIN'], ['Tarjeta', 'TARJETA']];
module.exports = { LUXURY, PAYMENT_METHODS };
