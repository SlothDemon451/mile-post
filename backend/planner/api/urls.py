from django.urls import path

from . import views

urlpatterns = [
    path("health", views.health),
    path("plans", views.PlanView.as_view()),
    path("places", views.PlacesView.as_view()),
    path("scenarios", views.scenarios),
]
