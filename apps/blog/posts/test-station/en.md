---
title: Bringing a test station for electricity meters to life
date: 2026-12-31
summary: I built the test system for electricity meter firmware from scratch. The mechanics are not mine; what I made is everything that makes it work, from data acquisition to a camera that reads the LCD.
stack: Python, OpenCV, Azure Pipelines
---

The firmware of an electricity meter keeps changing while it is developed, and every change can break something that was right the day before. Checking it by hand, one meter after another, is slow and easy to get wrong. So at my work there is a **test station**: a machine that holds a meter, connects to its test points, and tests it by itself.

I did not build the mechanics of the station. My part was to bring it to life: I made the test system from scratch, with all the services it needs.

![From above: spring-loaded pins go through an acrylic plate to the meter board. Every wire has a number](probes-top-tall.jpg)
![From the side: the tips of the pins that press on the test points of the board](probes-tips-tall.jpg)
![Relays in the panel of the station. The number on each wire makes it easy to trace when there is a problem](relays-tall.jpg)

## What it is for

The station is used while the meter firmware is developed, for two kinds of test:

- **Sanity test**: does the new firmware still do its basic things correctly?
- **Regression test**: is everything that was right yesterday still right after a change?

The station is integrated with a **CI pipeline in Azure**. So a test on a real meter is a part of the pipeline, not a job that somebody has to remember.

## The services inside

A station without software is only a clamp with many wires. These services are what make it able to test:

- **Data acquisition**: collects data from the station while a test runs.
- **IO detection**: reads the state of the inputs and outputs.
- **Communication**: talks to the meter under test.
- **Firmware injection**: puts the firmware to test on the meter, with no hands.

And there are some more services around these. Each service does one thing, and a test puts them in one sequence: put the firmware on the meter, start the meter, give a command, look at the result.

## A camera that reads the LCD

Some things show only on the display of the meter. For those I developed the vision part with **Python and OpenCV**. It does two things:

- **OCR**: reads the text on the LCD.
- **Event detection**: recognizes when something happens on the display.

![In the "LCD" window, text scrolls over the display of the meter, and the red letters are the ones the program recognized. On the left, the words it read from each frame](ocr-wide.jpg)

In that photo the text "Hello world. 1" scrolls from right to left. The program reads it frame by frame, at about 9 frames a second. In the terminal you can see a word grow letter by letter as it comes onto the display, and get cut again as it leaves on the left: `'worl'` becomes `'world'`, and `'Hello'` becomes `'ello'`, then `'llo'`.

I had used OpenCV before, in the [soccer robots at university](../soccer-robots/). Then it was to find a ball and a goal, now it is to read a display.

## The electricity too

An electricity meter works on mains power, so the station does too. Because I made the test system from scratch, I know its circuits. When there is a problem on the electrical side, I can deal with it myself first, before a technician has to be called.

## What I took home

This work taught me that testing firmware is more than writing test cases. There is the machine, the electricity, the camera, and the pipeline that runs it all. A test can be trusted only when all those parts work together.
